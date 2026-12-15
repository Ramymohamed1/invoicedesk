import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/models/prisma';

export const app = createApp();

export async function resetDatabase(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "invoice_items", "invoices", "clients", "users" RESTART IDENTITY CASCADE',
  );
}

export interface TestAccount {
  token: string;
  user: { id: string; email: string; businessName: string };
  email: string;
  password: string;
}

export async function registerAccount(overrides: Partial<{ businessName: string; email: string; password: string }> = {}): Promise<TestAccount> {
  const email = overrides.email ?? `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const password = overrides.password ?? 'password123';

  const response = await request(app)
    .post('/api/v1/auth/register')
    .send({ businessName: overrides.businessName ?? 'Test Studio', email, password })
    .expect(201);

  return { token: response.body.data.token, user: response.body.data.user, email, password };
}

export async function createClient(account: TestAccount, name = 'Acme Ltd'): Promise<{ id: string; name: string }> {
  const response = await request(app)
    .post('/api/v1/clients')
    .set('Authorization', `Bearer ${account.token}`)
    .send({ name, email: 'billing@acme.test' })
    .expect(201);

  return response.body.data;
}

export const sampleInvoice = (clientId: string) => ({
  clientId,
  issueDate: '2026-03-01',
  dueDate: '2026-03-15',
  taxRate: 10,
  notes: 'Thanks for your business.',
  items: [
    { description: 'Backend development', quantity: 10, unitPrice: 50 },
    { description: 'Deployment', quantity: 1, unitPrice: 200 },
  ],
});

export { prisma };
