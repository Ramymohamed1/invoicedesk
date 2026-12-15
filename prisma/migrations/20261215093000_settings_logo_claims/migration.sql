-- Business details a customer edits on the settings page, printed on the
-- invoice document: VAT registration number, logo and document language.
ALTER TABLE "users" ADD COLUMN "taxRegistrationNumber" TEXT;
ALTER TABLE "users" ADD COLUMN "logoData" TEXT;
ALTER TABLE "users" ADD COLUMN "logoMimeType" TEXT;
ALTER TABLE "users" ADD COLUMN "invoiceLanguage" TEXT NOT NULL DEFAULT 'en';

-- A public link holder can only report that they paid; the owner confirms it.
ALTER TABLE "invoices" ADD COLUMN "paymentClaimedAt" TIMESTAMP(3);
