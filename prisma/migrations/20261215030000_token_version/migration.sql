-- Revocation counter for session tokens: signing out bumps it, which invalidates
-- every token issued for this account before that moment.
ALTER TABLE "users" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
