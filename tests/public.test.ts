import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createClient, registerAccount, resetDatabase, sampleInvoice, type TestAccount } from './helpers';

const binaryParser = (res: NodeJS.ReadableStream, callback: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};

describe('public invoice route', () => {
  let account: TestAccount;
  let publicId: string;
  let invoiceId: string;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount({ businessName: 'Ramy Mohamed Studio' });
    const client = await createClient(account, 'Northwind Trading');

    const created = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${account.token}`)
      .send(sampleInvoice(client.id))
      .expect(201);

    publicId = created.body.data.publicId;
    invoiceId = created.body.data.id;

    // A public link only exists once the owner has sent the invoice.
    await request(app)
      .post(`/api/v1/invoices/${invoiceId}/status`)
      .set('Authorization', `Bearer ${account.token}`)
      .send({ status: 'SENT' })
      .expect(200);
  });

  it('renders the invoice without a login', async () => {
    const response = await request(app).get(`/i/${publicId}`).expect(200);

    expect(response.text).toContain('INV-0001');
    expect(response.text).toContain('Ramy Mohamed Studio');
    expect(response.text).toContain('Northwind Trading');
    expect(response.text).toContain('$770.00');
    expect(response.text).toContain('Download PDF');
    expect(response.text).toContain('Mark as paid');
  });

  it('returns 404 for an unknown public id', async () => {
    await request(app).get('/i/does-not-exist').expect(404);
  });

  it('serves a downloadable PDF', async () => {
    const response = await request(app)
      .get(`/i/${publicId}/pdf`)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);

    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain('INV-0001.pdf');
    const body = response.body as Buffer;
    expect(body.subarray(0, 4).toString()).toBe('%PDF');
    expect(body.length).toBeGreaterThan(1000);
  });

  it('marks the invoice as paid from the public page', async () => {
    await request(app).post(`/i/${publicId}/pay`).expect(302);

    const page = await request(app).get(`/i/${publicId}`).expect(200);
    expect(page.text).toContain('Paid');

    const invoice = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);
    expect(invoice.body.data.status).toBe('PAID');
    expect(invoice.body.data.paidAt).not.toBeNull();
  });

  it('keeps a second "mark as paid" press harmless', async () => {
    await request(app).post(`/i/${publicId}/pay`).expect(302);
    const first = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);

    await request(app).post(`/i/${publicId}/pay`).expect(302);
    const second = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);

    expect(second.body.data.paidAt).toBe(first.body.data.paidAt);
  });

  it('does not leak one invoice to another account public id', async () => {
    const other = await registerAccount({ email: 'other@example.com' });
    const otherClient = await createClient(other, 'Other Client');
    const otherInvoice = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${other.token}`)
      .send(sampleInvoice(otherClient.id))
      .expect(201);

    expect(otherInvoice.body.data.publicId).not.toBe(publicId);
    await request(app).get(`/i/${otherInvoice.body.data.publicId}`).expect(404);
  });

  it('serves the dashboard HTML for a signed in owner', async () => {
    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: account.password })
      .expect(302);

    const cookie = String(login.headers['set-cookie']).split(';')[0];
    const response = await request(app).get('/dashboard').set('Cookie', cookie).expect(200);
    expect(response.text).toContain('Dashboard');
    expect(response.text).toContain('INV-0001');
  });
});

describe('public invoice route security', () => {
  let account: TestAccount;
  let clientId: string;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount({ businessName: 'Ramy Mohamed Studio' });
    const client = await createClient(account, 'Northwind Trading');
    clientId = client.id;
  });

  const auth = () => ({ Authorization: `Bearer ${account.token}` });

  async function draftInvoice() {
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(clientId)).expect(201);
    return created.body.data as { id: string; publicId: string };
  }

  it('hides a draft invoice from its public link', async () => {
    const draft = await draftInvoice();

    await request(app).get(`/i/${draft.publicId}`).expect(404);
    await request(app).get(`/i/${draft.publicId}/pdf`).expect(404);
    await request(app).post(`/i/${draft.publicId}/pay`).expect(404);

    const after = await request(app).get(`/api/v1/invoices/${draft.id}`).set(auth()).expect(200);
    expect(after.body.data.status).toBe('DRAFT');
  });

  it('lets the owner download a draft PDF while the public link stays closed', async () => {
    const draft = await draftInvoice();

    const response = await request(app)
      .get(`/api/v1/invoices/${draft.id}/pdf`)
      .set(auth())
      .buffer(true)
      .parse(binaryParser)
      .expect(200);

    expect((response.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    await request(app).get(`/i/${draft.publicId}/pdf`).expect(404);
  });

  it('tells search engines and other sites to leave the public page alone', async () => {
    const created = await draftInvoice();
    await request(app).post(`/api/v1/invoices/${created.id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);

    const response = await request(app).get(`/i/${created.publicId}`).expect(200);
    expect(response.headers['referrer-policy']).toBe('same-origin');
    expect(response.headers['x-robots-tag']).toMatch(/noindex/);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('escapes the values it prints on the public page', async () => {
    const client = await createClient(account, '<img src=x onerror=alert(1)>');
    const created = await request(app)
      .post('/api/v1/invoices')
      .set(auth())
      .send({ ...sampleInvoice(client.id), notes: '</div><script>alert(2)</script>' })
      .expect(201);
    await request(app).post(`/api/v1/invoices/${created.body.data.id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);

    const page = await request(app).get(`/i/${created.body.data.publicId}`).expect(200);
    expect(page.text).not.toContain('<img src=x onerror');
    expect(page.text).not.toContain('<script>alert(2)</script>');
    expect(page.text).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('builds the shared link from APP_URL instead of a forged Host header', async () => {
    const created = await draftInvoice();

    const response = await request(app)
      .get(`/api/v1/invoices/${created.id}`)
      .set(auth())
      .set('Host', 'attacker.example')
      .expect(200);

    expect(response.body.data.publicUrl).not.toContain('attacker.example');
    expect(response.body.data.publicUrl).toBe(`http://localhost:3000/i/${created.publicId}`);
  });
});
