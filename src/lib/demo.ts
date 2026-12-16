/**
 * Who a demo visitor is.
 *
 * Kept free of database imports so views and middleware can ask the question
 * without pulling the Prisma client in behind them. The rows themselves are
 * created in `demo-workspace.ts`.
 */

export const GUEST_EMAIL_DOMAIN = 'demo.invoicedesk.dev';

const GUEST_EMAIL_PREFIX = 'guest-';

/** Guest workspaces nobody came back to are deleted after this many days. */
export const GUEST_MAX_AGE_DAYS = 7;

export function isGuestEmail(email: string): boolean {
  return email.startsWith(GUEST_EMAIL_PREFIX) && email.endsWith(`@${GUEST_EMAIL_DOMAIN}`);
}

export const GUEST_EMAIL_PREFIX_FOR_QUERIES = GUEST_EMAIL_PREFIX;
