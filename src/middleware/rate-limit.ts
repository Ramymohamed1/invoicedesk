import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import type { Request } from 'express';

/**
 * Brute force protection. The login budget is counted per IP and per email, so
 * hammering one account from one address runs out quickly while a shared office
 * IP still works for everyone else. The public invoice routes get their own
 * looser budget because they are unauthenticated and their ids are guessable
 * only by brute force.
 */
/**
 * IPv6 visitors own whole /64 blocks, so a single attacker can rotate the last
 * bits of the address for free. Group on the /64 the way the library's default
 * key generator does, and let it know we handled that.
 */
function ipBucket(req: Request): string {
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const v4Mapped = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (!v4Mapped.includes(':')) return v4Mapped;
  const [head] = v4Mapped.split('::');
  const groups = head ? head.split(':') : [];
  return `${groups.slice(0, 4).join(':')}::/64`;
}

function loginKey(req: Request): string {
  const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
  return `${ipBucket(req)}|${email}`;
}

export function createRateLimiters() {
  const common = {
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    // ipBucket() already collapses IPv6 to a /64 network.
    validate: { keyGeneratorIpFallback: false } as const,
  };

  return {
    login: rateLimit({
      ...common,
      windowMs: 15 * 60 * 1000,
      limit: 10,
      keyGenerator: loginKey,
      message: { error: { message: 'Too many sign-in attempts. Try again in a few minutes.' } },
    }),
    register: rateLimit({
      ...common,
      windowMs: 60 * 60 * 1000,
      limit: 10,
      message: { error: { message: 'Too many accounts created from here. Try again later.' } },
    }),
    publicRead: rateLimit({
      ...common,
      windowMs: 60 * 1000,
      limit: 60,
      message: { error: { message: 'Too many requests. Slow down and try again shortly.' } },
    }),
    publicPay: rateLimit({
      ...common,
      windowMs: 60 * 1000,
      limit: 10,
      message: { error: { message: 'Too many requests. Slow down and try again shortly.' } },
    }),
  } satisfies Record<string, RateLimitRequestHandler>;
}

export type RateLimiters = ReturnType<typeof createRateLimiters>;
