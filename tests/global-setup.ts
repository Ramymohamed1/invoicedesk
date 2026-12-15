import { execSync } from 'node:child_process';
import 'dotenv/config';

/**
 * Applies the Prisma migrations to the test database once per run.
 * Set TEST_DATABASE_URL (see .env.example) so tests never touch dev data.
 */
export default function setup(): void {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set TEST_DATABASE_URL (or DATABASE_URL) before running the tests.');

  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
