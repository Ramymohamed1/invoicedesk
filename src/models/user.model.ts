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
  taxRegistrationNumber: true,
  invoiceLanguage: true,
  nextInvoiceNumber: true,
  // The image bytes stay in the database; the app only needs to know whether
  // there is one and what type it is.
  logoMimeType: true,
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

/** The business details printed on every invoice, edited on the settings page. */
export interface ProfileInput {
  businessName: string;
  businessEmail?: string | undefined;
  businessPhone?: string | undefined;
  businessAddress?: string | undefined;
  invoicePrefix: string;
  taxRegistrationNumber?: string | undefined;
  invoiceLanguage: 'en' | 'ar';
}

export function updateProfile(userId: string, input: ProfileInput): Promise<AuthUser> {
  return prisma.user.update({
    where: { id: userId },
    data: {
      businessName: input.businessName,
      businessEmail: input.businessEmail ?? null,
      businessPhone: input.businessPhone ?? null,
      businessAddress: input.businessAddress ?? null,
      invoicePrefix: input.invoicePrefix,
      taxRegistrationNumber: input.taxRegistrationNumber ?? null,
      invoiceLanguage: input.invoiceLanguage,
    },
    select: authUserSelect,
  });
}

/**
 * Replaces the password after checking the current one, and returns the new
 * token version. Bumping it ends every other session; the caller mints a fresh
 * token for the browser that made the change so it stays signed in.
 */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<number> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw unauthorized();

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) throw unauthorized('Your current password is not correct');

  const passwordHash = await hashPassword(newPassword);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });

  return updated.tokenVersion;
}

export interface StoredLogo {
  /** Base64 bytes, as stored. */
  data: string;
  mimeType: string;
}

export function setLogo(userId: string, logo: StoredLogo): Promise<unknown> {
  return prisma.user.update({
    where: { id: userId },
    data: { logoData: logo.data, logoMimeType: logo.mimeType },
    select: { id: true },
  });
}

export function clearLogo(userId: string): Promise<unknown> {
  return prisma.user.update({
    where: { id: userId },
    data: { logoData: null, logoMimeType: null },
    select: { id: true },
  });
}

export async function findLogo(userId: string): Promise<StoredLogo | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { logoData: true, logoMimeType: true },
  });
  if (!user?.logoData || !user.logoMimeType) return null;
  return { data: user.logoData, mimeType: user.logoMimeType };
}
