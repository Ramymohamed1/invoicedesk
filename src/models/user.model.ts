import type { Prisma } from '@prisma/client';
import { conflict, unauthorized } from '../lib/http';
import { hashPassword, verifyPassword } from '../lib/password';
import { prisma } from './prisma';
import type { LoginInput, RegisterInput } from '../validation/auth.schema';

/** The user fields the app is allowed to send to a client. */
export const authUserSelect = {
  id: true,
  email: true,
  businessName: true,
  businessEmail: true,
  businessPhone: true,
  businessAddress: true,
  currency: true,
  invoicePrefix: true,
} as const;

export type AuthUser = Prisma.UserGetPayload<{ select: typeof authUserSelect }>;

/** AuthUser plus the revocation counter, used only when minting a token. */
const sessionUserSelect = { ...authUserSelect, tokenVersion: true } as const;

export type SessionUser = Prisma.UserGetPayload<{ select: typeof sessionUserSelect }>;

export function toAuthUser(user: SessionUser): AuthUser {
  const { tokenVersion: _ignored, ...safe } = user;
  return safe;
}

export async function register(input: RegisterInput): Promise<SessionUser> {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw conflict('An account with that email already exists');

  const passwordHash = await hashPassword(input.password);

  return prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      businessName: input.businessName,
      businessEmail: input.email,
      currency: input.currency,
    },
    select: sessionUserSelect,
  });
}

export async function authenticate(input: LoginInput): Promise<SessionUser> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Compare against a hash even when the email is unknown so both paths take
  // the same amount of time.
  const hash = user?.passwordHash ?? '$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const valid = await verifyPassword(input.password, hash);

  if (!user || !valid) throw unauthorized('Incorrect email or password');

  return prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: sessionUserSelect });
}

/** Invalidates every token issued for this account before this moment. */
export function revokeSessions(userId: string): Promise<{ tokenVersion: number }> {
  return prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
}

export function findById(userId: string): Promise<AuthUser | null> {
  return prisma.user.findUnique({ where: { id: userId }, select: authUserSelect });
}
