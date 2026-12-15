import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  app,
  createClient,
  loginCookie,
  registerAccount,
  resetDatabase,
  sampleInvoice,
  type TestAccount,
} from './helpers';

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
    expect(response.text).toContain('I have paid this invoice');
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

  it('records a payment claim without marking the invoice paid', async () => {
    await request(app).post(`/i/${publicId}/claim`).expect(302);

    const page = await request(app).get(`/i/${publicId}`).expect(200);
    expect(page.text).toContain('Waiting for the business to confirm');
    // The claim is a message to the owner, not a settlement: the button is gone
    // and the invoice is still unpaid.
    expect(page.text).not.toContain('I have paid this invoice');

    const invoice = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);
    expect(invoice.body.data.status).toBe('SENT');
    expect(invoice.body.data.paidAt).toBeNull();
    expect(invoice.body.data.paymentClaimedAt).not.toBeNull();
  });

  it('keeps a second claim harmless', async () => {
    await request(app).post(`/i/${publicId}/claim`).expect(302);
    const first = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);

    await request(app).post(`/i/${publicId}/claim`).expect(302);
    const second = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);

    expect(second.body.data.paymentClaimedAt).toBe(first.body.data.paymentClaimedAt);
    expect(second.body.data.status).toBe('SENT');
  });

  it('only the owner can turn a claim into a paid invoice', async () => {
    await request(app).post(`/i/${publicId}/claim`).expect(302);

    // A stranger cannot confirm it: the confirm route needs the owner's session.
    await request(app).post(`/invoices/${invoiceId}/claim/confirm`).expect(302);
    const stillSent = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);
    expect(stillSent.body.data.status).toBe('SENT');

    const cookie = await loginCookie(account);
    const detail = await request(app).get(`/invoices/${invoiceId}`).set('Cookie', cookie).expect(200);
    expect(detail.text).toContain('says they paid');

    await request(app).post(`/invoices/${invoiceId}/claim/confirm`).set('Cookie', cookie).expect(302);

    const paid = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);
    expect(paid.body.data.status).toBe('PAID');
    expect(paid.body.data.paidAt).not.toBeNull();
  });

  it('lets the owner dismiss a claim it did not receive', async () => {
    await request(app).post(`/i/${publicId}/claim`).expect(302);
    const cookie = await loginCookie(account);
    await request(app).post(`/invoices/${invoiceId}/claim/dismiss`).set('Cookie', cookie).expect(302);

    const invoice = await request(app)
      .get(`/api/v1/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);
    expect(invoice.body.data.paymentClaimedAt).toBeNull();
    expect(invoice.body.data.status).toBe('SENT');
  });

  it('prints the document in Arabic when asked, and keeps English working', async () => {
    const english = await request(app).get(`/i/${publicId}`).expect(200);
    expect(english.text).toContain('BILLED TO');
    expect(english.text).toContain('dir="ltr"');

    const arabic = await request(app).get(`/i/${publicId}?lang=ar`).expect(200);
    expect(arabic.text).toContain('dir="rtl"');
    expect(arabic.text).toContain('فاتورة إلى');
    expect(arabic.text).toContain('تاريخ الإصدار');
    expect(arabic.text).toContain('الإجمالي');
    expect(arabic.text).toContain('?lang=en');
  });

  it('serves the PDF in both languages', async () => {
    for (const lang of ['en', 'ar']) {
      const response = await request(app)
        .get(`/i/${publicId}/pdf?lang=${lang}`)
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect(response.headers['content-type']).toContain('application/pdf');
      expect((response.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    }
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
    await request(app).post(`/i/${draft.publicId}/claim`).expect(404);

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
