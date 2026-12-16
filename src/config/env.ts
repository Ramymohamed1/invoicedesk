import 'dotenv/config';
import { z } from 'zod';

const PLACEHOLDER_SECRETS = new Set([
  'replace-me-with-a-long-random-string',
  'change-me',
  'secret',
  'dev-only-secret-please-change-0123456789abcdef',
]);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters long'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  APP_URL: z.string().default('http://localhost:3000'),
  // "true" or "false". Left unset, production is a public demo and anything
  // else is a normal app.
  DEMO_MODE: z.enum(['true', 'false']).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`);
  console.error(['Invalid environment configuration:', ...problems, '', 'Copy .env.example to .env and fill it in.'].join('\n'));
  process.exit(1);
}

const raw = parsed.data;

// A production deploy must not run on the placeholder from .env.example, a short
// secret, or the development value that lives in the repository.
if (raw.NODE_ENV === 'production') {
  if (PLACEHOLDER_SECRETS.has(raw.JWT_SECRET)) {
    console.error('Invalid environment configuration:\n  - JWT_SECRET: set a real secret, not the example value.');
    process.exit(1);
  }
  if (raw.JWT_SECRET.length < 32) {
    console.error('Invalid environment configuration:\n  - JWT_SECRET: must be at least 32 characters in production.');
    process.exit(1);
  }
  if (!raw.APP_URL.startsWith('https://')) {
    console.error('Invalid environment configuration:\n  - APP_URL: must be an https URL in production.');
    process.exit(1);
  }
}

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  isDevelopment: raw.NODE_ENV === 'development',
  // A deployed copy of this repository is a public demo unless it says
  // otherwise: a visitor lands in a workspace of their own, no account needed.
  // DEMO_MODE=false turns it into an ordinary app with real accounts.
  demoMode: raw.DEMO_MODE === undefined ? raw.NODE_ENV === 'production' : raw.DEMO_MODE === 'true',
};

export type Env = typeof env;
