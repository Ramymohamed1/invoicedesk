import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { resetTenant } from '../src/lib/demo-workspace';

/**
 * Seeds the showcase account: the one the README and the portfolio page link
 * to. Demo visitors never reach it, because each of them gets a workspace of
 * their own (see src/lib/demo-workspace.ts).
 */

const DEMO_EMAIL = 'demo@invoicedesk.dev';
const DEMO_PASSWORD = 'demo1234';

/** The sample public invoice used in the README and on the portfolio page. */
const SHOWCASE_PUBLIC_ID = 'yN2_EMOvbb2g';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { passwordHash },
    create: {
      email: DEMO_EMAIL,
      passwordHash,
      businessName: 'Ramy Mohamed Studio',
      businessEmail: DEMO_EMAIL,
      businessPhone: '+20 100 123 4567',
      businessAddress: '12 El Gomhoreya Street\nMansoura, Egypt',
      currency: 'USD',
      invoicePrefix: 'INV',
      taxRegistrationNumber: '542-123-456',
      invoiceLanguage: 'en',
      nextInvoiceNumber: 1,
    },
    select: { id: true },
  });

  // Re-seeding is safe: the showcase data is rebuilt from scratch, and the
  // public id of the sample invoice stays the same.
  await resetTenant(user.id, { showcasePublicId: SHOWCASE_PUBLIC_ID });

  console.log(`Seeded the showcase account: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`3 clients, 3 invoices, sample link /i/${SHOWCASE_PUBLIC_ID}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
