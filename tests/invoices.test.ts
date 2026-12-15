import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createClient, prisma, registerAccount, resetDatabase, sampleInvoice, type TestAccount } from './helpers';

describe('invoices', () => {
  let account: TestAccount;
  let clientId: string;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount();
    const client = await createClient(account);
    clientId = client.id;
  });

  const auth = () => ({ Authorization: `Bearer ${account.token}` });

  it('creates a draft invoice with computed totals and a sequential number', async () => {
    const response = await request(app)
      .post('/api/v1/invoices')
      .set(auth())
      .send(sampleInvoice(clientId))
      .expect(201);

    const invoice = response.body.data;
    expect(invoice.number).toBe('INV-0001');
    expect(invoice.status).toBe('DRAFT');
    expect(invoice.subtotalCents).toBe(70_000);
    expect(invoice.taxCents).toBe(7_000);
    expect(invoice.totalCents).toBe(77_000);
    expect(invoice.items).toHaveLength(2);
    expect(invoice.publicId).toEqual(expect.any(String));
    expect(invoice.publicUrl).toContain(`/i/${invoice.publicId}`);

    const second = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);
    expect(second.body.data.number).toBe('INV-0002');
  });

  it('rejects an invoice without line items', async () => {
    const response = await request(app)
      .post('/api/v1/invoices')
      .set(auth())
      .send({ ...sampleInvoice(clientId), items: [] })
      .expect(422);

    expect(response.body.error.details).toContainEqual({
      field: 'items',
      message: expect.stringMatching(/at least one/i),
    });
  });

  it('rejects a due date before the issue date', async () => {
    const response = await request(app)
      .post('/api/v1/invoices')
      .set(auth())
      .send({ ...sampleInvoice(clientId), issueDate: '2026-03-20', dueDate: '2026-03-01' })
      .expect(422);

    expect(response.body.error.details).toContainEqual({
      field: 'dueDate',
      message: expect.stringMatching(/before the issue date/i),
    });
  });

  it('edits a draft invoice and recalculates the totals', async () => {
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);

    const updated = await request(app)
      .put(`/api/v1/invoices/${created.body.data.id}`)
      .set(auth())
      .send({
        ...sampleInvoice(clientId),
        taxRate: 0,
        items: [{ description: 'Only one line now', quantity: 2, unitPrice: 150 }],
      })
      .expect(200);

    expect(updated.body.data.items).toHaveLength(1);
    expect(updated.body.data.subtotalCents).toBe(30_000);
    expect(updated.body.data.taxCents).toBe(0);
    expect(updated.body.data.totalCents).toBe(30_000);
  });

  it('locks a sent invoice against edits', async () => {
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);
    const id = created.body.data.id;

    await request(app).post(`/api/v1/invoices/${id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);

    const response = await request(app).put(`/api/v1/invoices/${id}`).set(auth()).send(sampleInvoice(clientId)).expect(409);
    expect(response.body.error.message).toMatch(/only draft invoices can be edited/i);
  });

  it('moves a draft to sent and then to paid, and refuses to reopen it', async () => {
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);
    const id = created.body.data.id;

    const sent = await request(app).post(`/api/v1/invoices/${id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);
    expect(sent.body.data.status).toBe('SENT');
    expect(sent.body.data.sentAt).not.toBeNull();

    const paid = await request(app).post(`/api/v1/invoices/${id}/status`).set(auth()).send({ status: 'PAID' }).expect(200);
    expect(paid.body.data.status).toBe('PAID');
    expect(paid.body.data.paidAt).not.toBeNull();

    await request(app).post(`/api/v1/invoices/${id}/status`).set(auth()).send({ status: 'SENT' }).expect(409);
  });

  it('flags a sent invoice as overdue once the due date has passed', async () => {
    const created = await request(app)
      .post('/api/v1/invoices')
      .set(auth())
      .send({ ...sampleInvoice(clientId), issueDate: '2020-01-01', dueDate: '2020-01-15' })
      .expect(201);

    await request(app).post(`/api/v1/invoices/${created.body.data.id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);

    const list = await request(app).get('/api/v1/invoices?status=OVERDUE').set(auth()).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].status).toBe('OVERDUE');

    const dashboard = await request(app).get('/api/v1/dashboard').set(auth()).expect(200);
    expect(dashboard.body.data.overdueCount).toBe(1);
    expect(dashboard.body.data.outstandingCents).toBe(77_000);
  });

  it('filters the list by search term', async () => {
    await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);

    const hit = await request(app).get('/api/v1/invoices?q=acme').set(auth()).expect(200);
    expect(hit.body.data).toHaveLength(1);

    const miss = await request(app).get('/api/v1/invoices?q=zzz').set(auth()).expect(200);
    expect(miss.body.data).toHaveLength(0);
  });

  it('deletes drafts only', async () => {
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);
    const id = created.body.data.id;

    await request(app).post(`/api/v1/invoices/${id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);
    await request(app).delete(`/api/v1/invoices/${id}`).set(auth()).expect(409);

    const draft = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);
    await request(app).delete(`/api/v1/invoices/${draft.body.data.id}`).set(auth()).expect(204);

    const remaining = await prisma.invoice.count();
    expect(remaining).toBe(1);
  });

  it('keeps one account out of another account data', async () => {
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);

    const other = await registerAccount({ email: 'other@example.com' });
    await request(app)
      .get(`/api/v1/invoices/${created.body.data.id}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);

    const otherList = await request(app).get('/api/v1/invoices').set('Authorization', `Bearer ${other.token}`).expect(200);
    expect(otherList.body.data).toHaveLength(0);
  });

  it('refuses to delete a client that still has invoices', async () => {
    await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);

    const response = await request(app).delete(`/api/v1/clients/${clientId}`).set(auth()).expect(409);
    expect(response.body.error.message).toMatch(/cannot be deleted/i);
  });

  it('creates, lists and updates clients', async () => {
    const created = await request(app)
      .post('/api/v1/clients')
      .set(auth())
      .send({ name: 'Laila Fouad', company: 'Nile Analytics', email: 'laila@nile.test' })
      .expect(201);

    const updated = await request(app)
      .put(`/api/v1/clients/${created.body.data.id}`)
      .set(auth())
      .send({ name: 'Laila Fouad', company: 'Nile Analytics Ltd' })
      .expect(200);
    expect(updated.body.data.company).toBe('Nile Analytics Ltd');

    const list = await request(app).get('/api/v1/clients?q=nile').set(auth()).expect(200);
    expect(list.body.data.length).toBeGreaterThanOrEqual(1);
  });
});
