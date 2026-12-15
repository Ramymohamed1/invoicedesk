import bcrypt from 'bcryptjs';

// bcrypt only uses the first 72 bytes of a password, and 12 rounds costs about
// 250ms on a small cloud instance - a good default for a login endpoint.
const SALT_ROUNDS = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
