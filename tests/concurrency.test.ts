import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { app, createClient, prisma, registerAccount, resetDatabase, sampleInvoice, type TestAccount } from './helpers';

/**
 * Two requests that arrive together must not both pass a check and then both
 * write. Each test here fires the pair at once and asserts the invariant that
 * has to survive, not just the response codes.
 */

const auth = (account: TestAccount) => `Bearer ${account.token}`;

describe('two requests at once', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('gives two simultaneous invoices two different numbers', async () => {
    const account = await registerAccount();
    const client = await createClient(account);

    const [first, second] = await Promise.all([
      request(app).post('/api/v1/invoices').set('Authorization', auth(account)).send(sampleInvoice(client.id)),
      request(app).post('/api/v1/invoices').set('Authorization', auth(account)).send(sampleInvoice(client.id)),
    ]);

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(first.body.data.number).not.toBe(second.body.data.number);

    const stored = await prisma.invoice.findMany({
      where: { userId: account.user.id },
      select: { number: true },
      orderBy: { number: 'asc' },
    });
    expect(stored.map((invoice) => invoice.number)).toEqual(['INV-0001', 'INV-0002']);
  });

  it('does not mix two edits of the same draft', async () => {
    const account = await registerAccount();
    const client = await createClient(account);
    const created = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', auth(account))
      .send(sampleInvoice(client.id))
      .expect(201);
    const invoiceId = created.body.data.id as string;

    const oneLine = { ...sampleInvoice(client.id), notes: 'A', items: [{ description: 'One', quantity: 1, unitPrice: 10 }] };
    const twoLines = {
      ...sampleInvoice(client.id),
      notes: 'B',
      items: [
        { description: 'Two', quantity: 1, unitPrice: 20 },
        { description: 'Three', quantity: 1, unitPrice: 5 },
      ],
    };

    const [first, second] = await Promise.all([
      request(app).put(`/api/v1/invoices/${invoiceId}`).set('Authorization', auth(account)).send(oneLine),
      request(app).put(`/api/v1/invoices/${invoiceId}`).set('Authorization', auth(account)).send(twoLines),
    ]);

    expect([first.status, second.status]).toEqual([200, 200]);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { items: true } });
    const descriptions = stored.items.map((item) => item.description).sort();
    // One edit won outright; the invoice never carries both sets of lines.
    const oneEdit = JSON.stringify(['One']);
    const theOtherEdit = JSON.stringify(['Three', 'Two']);
    expect([oneEdit, theOtherEdit]).toContain(JSON.stringify(descriptions));
    const lineSum = stored.items.reduce((total, item) => total + item.amountCents, 0);
    expect(stored.subtotalCents).toBe(lineSum);
  });

  it('keeps a paid invoice paid when the two status changes race', async () => {
    const account = await registerAccount();
    const client = await createClient(account);
    const created = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', auth(account))
      .send(sampleInvoice(client.id))
      .expect(201);
    const invoiceId = created.body.data.id as string;

    const [paid, sent] = await Promise.all([
      request(app).post(`/api/v1/invoices/${invoiceId}/status`).set('Authorization', auth(account)).send({ status: 'PAID' }),
      request(app).post(`/api/v1/invoices/${invoiceId}/status`).set('Authorization', auth(account)).send({ status: 'SENT' }),
    ]);

    expect([paid.status, sent.status].every((status) => status < 500)).toBe(true);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(stored.status).toBe('PAID');
    expect(stored.paidAt).not.toBeNull();
  });

  it('never leaves an invoice pointing at a deleted client', async () => {
    const account = await registerAccount();
    const client = await createClient(account);

    const [deleted, invoice] = await Promise.all([
      request(app).delete(`/api/v1/clients/${client.id}`).set('Authorization', auth(account)),
      request(app).post('/api/v1/invoices').set('Authorization', auth(account)).send(sampleInvoice(client.id)),
    ]);

    expect(deleted.status).toBeLessThan(500);
    expect(invoice.status).toBeLessThan(500);

    const invoices = await prisma.invoice.count({ where: { clientId: client.id } });
    const survivor = await prisma.client.findUnique({ where: { id: client.id } });
    // Either the delete won and no invoice exists, or the invoice won and the
    // client is still there. Never an invoice whose client is gone.
    if (invoices > 0) expect(survivor).not.toBeNull();
    else expect(survivor).toBeNull();
  });

  it('survives the demo reset being pressed twice at once', async () => {
    const demoApp = createApp({ demoMode: true });
    const started = await request(demoApp).get('/').expect(302);
    const cookie = String(started.headers['set-cookie']).split(';')[0] ?? '';
    const me = await request(demoApp).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
    const userId = me.body.data.user.id as string;

    const [first, second] = await Promise.all([
      request(demoApp).post('/demo/reset').set('Cookie', cookie),
      request(demoApp).post('/demo/reset').set('Cookie', cookie),
    ]);

    expect([first.status, second.status]).toEqual([302, 302]);
    expect(await prisma.invoice.count({ where: { userId } })).toBe(3);
    expect(await prisma.client.count({ where: { userId } })).toBe(3);
  });
});
