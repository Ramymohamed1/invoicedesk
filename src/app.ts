import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { env } from './config/env';
import { AUTH_COOKIE, authenticate } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error';
import { createRateLimiters } from './middleware/rate-limit';
import { apiRouter } from './routes/api.routes';
import { docsRouter } from './routes/docs.routes';
import { pageRouter } from './routes/page.routes';
import { publicRouter } from './routes/public.routes';

function resolvePublicDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'public'),
    path.resolve(__dirname, '..', 'public'),
    path.resolve(__dirname, '..', '..', 'public'),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'styles.css'))) ?? candidates[0]!;
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  // The templates use style="" attributes for small layout tweaks.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "object-src 'none'",
].join('; ');

function securityHeaders(production: boolean) {
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (production) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    // The public invoice URL is the only thing protecting that page, so it must
    // never travel in a Referer header to another site. "same-origin" keeps it
    // on our own server; "no-referrer" would also make Chrome send
    // "Origin: null" on the pay form, which the origin check below rejects.
    if (req.path.startsWith('/i/')) {
      res.setHeader('Referrer-Policy', 'same-origin');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  };
}

/**
 * Defence in depth for the cookie based forms: a state changing request that
 * arrives with the session cookie must come from our own origin. SameSite=Lax
 * already blocks the classic cross-site form post, this catches anything that
 * slips past it.
 */
function sameOriginGuard() {
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();

    const cookies = req.cookies as Record<string, string> | undefined;
    if (!cookies?.[AUTH_COOKIE]) return next(); // bearer-token API clients have no cookie to abuse

    const source = req.get('origin') ?? req.get('referer');
    if (!source) return next();

    const allowed = new Set<string>();
    const host = req.get('host');
    if (host) allowed.add(host);
    if (env.APP_URL) {
      try {
        allowed.add(new URL(env.APP_URL).host);
      } catch {
        /* a malformed APP_URL is already rejected by the env schema */
      }
    }

    // Browsers send "Origin: null" for some sandboxed or opaque documents. That
    // is not a usable signal, and the cookie's SameSite=Lax already stops those
    // requests from carrying the session in the first place.
    if (source === 'null') return next();

    let sourceHost: string | null = null;
    try {
      sourceHost = new URL(source).host;
    } catch {
      sourceHost = null;
    }

    if (sourceHost && allowed.has(sourceHost)) return next();

    res.status(403).type('html').send('<h1>Request blocked</h1><p>This form was submitted from another site.</p>');
  };
}

export interface AppOptions {
  /** Brute force protection. Off by default in the test run. */
  rateLimit?: boolean;
  /** Public demo: every visitor gets a workspace of their own. Defaults to env.demoMode. */
  demoMode?: boolean;
}

export function createApp(options: AppOptions = {}): express.Express {
  const rateLimitEnabled = options.rateLimit ?? !env.isTest;
  const demoMode = options.demoMode ?? env.demoMode;
  const app = express();

  // The routes and views that behave differently for a demo visitor read this.
  app.locals.demoMode = demoMode;

  app.disable('x-powered-by');
  // Behind a proxy the visitor's address arrives in X-Forwarded-For; without
  // this every rate limit would key on the proxy's address.
  if (env.isProduction) app.set('trust proxy', 1);

  app.use(securityHeaders(env.isProduction));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(express.static(resolvePublicDir(), { maxAge: env.isProduction ? '7d' : 0 }));

  app.use(authenticate);
  app.use(sameOriginGuard());

  const limiters = rateLimitEnabled ? createRateLimiters() : null;

  if (limiters) {
    app.use('/login', limiters.login);
    app.use('/api/v1/auth/login', limiters.login);
    app.use('/register', limiters.register);
    app.use('/api/v1/auth/register', limiters.register);
    app.use('/i', limiters.publicRead);
    // The demo API is public too, so it gets the same read budget as a shared link.
    app.use('/api/v1/demo', limiters.publicRead);
    // A public link holder can only file a payment claim; the owner confirms it.
    app.post('/i/:publicId/claim', limiters.publicPay);

    // Only the landing page creates a workspace, so only that route needs a
    // budget against a script asking for thousands of them.
    if (demoMode) app.get('/', limiters.demoStart);
  }

  if (demoMode) {
    // A demo has no accounts. Closing password sign-in also keeps the seeded
    // showcase account out of reach: it owns the invoice the portfolio page
    // links to, and nothing a visitor does should be able to delete it.
    app.all(['/api/v1/auth/login', '/api/v1/auth/register'], (_req, res) => {
      res.status(403).json({ error: { message: 'This demo has no accounts. Reload the home page to get a workspace.' } });
    });
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime(), demoMode });
  });

  app.use('/i', publicRouter);
  app.use('/api/v1', apiRouter);
  app.use('/docs', docsRouter);
  app.use('/', pageRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
