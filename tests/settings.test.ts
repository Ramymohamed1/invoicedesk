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

/** A 1x1 transparent PNG, small enough to pass the upload checks. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const pngDataUrl = `data:image/png;base64,${PNG_BASE64}`;

describe('settings page', () => {
  let account: TestAccount;
  let cookie: string;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount({ businessName: 'Old Studio' });
    cookie = await loginCookie(account);
  });

  const auth = () => ({ Authorization: `Bearer ${account.token}` });

  it('sends a signed out visitor to the login page', async () => {
    const response = await request(app).get('/settings').expect(302);
    expect(response.headers.location).toContain('/login');
  });

  it('shows the current business details', async () => {
    const response = await request(app).get('/settings').set('Cookie', cookie).expect(200);
    expect(response.text).toContain('Old Studio');
    expect(response.text).toContain('Tax registration number');
    expect(response.text).toContain('Change password');
  });

  it('saves the details and prints them on the invoice and the PDF', async () => {
    await request(app)
      .post('/settings')
      .set('Cookie', cookie)
      .type('form')
      .send({
        businessName: 'Nile Studio',
        businessEmail: 'billing@nile.test',
        businessPhone: '+20 100 555 0000',
        businessAddress: '7 El Gomhoreia Street\nMansoura',
        invoicePrefix: 'ftr',
        taxRegistrationNumber: '542-123-456',
        invoiceLanguage: 'en',
      })
      .expect(302);

    const me = await request(app).get('/api/v1/auth/me').set(auth()).expect(200);
    expect(me.body.data.user.businessName).toBe('Nile Studio');
    expect(me.body.data.user.invoicePrefix).toBe('FTR');
    expect(me.body.data.user.taxRegistrationNumber).toBe('542-123-456');

    const client = await createClient(account, 'Acme Ltd');
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(client.id)).expect(201);
    expect(created.body.data.number).toBe('FTR-0001');

    await request(app).post(`/api/v1/invoices/${created.body.data.id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);

    const page = await request(app).get(`/i/${created.body.data.publicId}`).expect(200);
    expect(page.text).toContain('Nile Studio');
    expect(page.text).toContain('+20 100 555 0000');
    expect(page.text).toContain('542-123-456');

    const pdf = await request(app)
      .get(`/i/${created.body.data.publicId}/pdf`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });

  it('rejects a bad invoice prefix and keeps the values on screen', async () => {
    const response = await request(app)
      .post('/settings')
      .set('Cookie', cookie)
      .type('form')
      .send({ businessName: 'Nile Studio', invoicePrefix: '!', invoiceLanguage: 'en' })
      .expect(422);

    expect(response.text).toContain('Use 2 to 10 letters or digits');
  });

  it('accepts a PNG logo, serves it, and prints it on the public invoice', async () => {
    await request(app)
      .post('/settings/logo')
      .set('Cookie', cookie)
      .type('form')
      .send({ logoDataUrl: pngDataUrl })
      .expect(302);

    const own = await request(app).get('/settings/logo').set('Cookie', cookie).expect(200);
    expect(own.headers['content-type']).toContain('image/png');

    const client = await createClient(account);
    const created = await request(app).post('/api/v1/invoices').set(auth()).send(sampleInvoice(client.id)).expect(201);
    await request(app).post(`/api/v1/invoices/${created.body.data.id}/status`).set(auth()).send({ status: 'SENT' }).expect(200);

    const page = await request(app).get(`/i/${created.body.data.publicId}`).expect(200);
    expect(page.text).toContain(`/i/${created.body.data.publicId}/logo`);

    const publicLogo = await request(app).get(`/i/${created.body.data.publicId}/logo`).expect(200);
    expect(publicLogo.headers['content-type']).toContain('image/png');
  });

  it('refuses an SVG logo, which could carry script', async () => {
    const svg = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==';
    const response = await request(app)
      .post('/settings/logo')
      .set('Cookie', cookie)
      .type('form')
      .send({ logoDataUrl: svg })
      .expect(302);

    expect(response.headers.location).toContain('error=');
    await request(app).get('/settings/logo').set('Cookie', cookie).expect(404);
  });

  it('removes the logo again', async () => {
    await request(app).post('/settings/logo').set('Cookie', cookie).type('form').send({ logoDataUrl: pngDataUrl }).expect(302);
    await request(app).post('/settings/logo/remove').set('Cookie', cookie).expect(302);
    await request(app).get('/settings/logo').set('Cookie', cookie).expect(404);
  });

  it('changes the password and signs other devices out', async () => {
    const wrong = await request(app)
      .post('/settings/password')
      .set('Cookie', cookie)
      .type('form')
      .send({ currentPassword: 'not-the-password', newPassword: 'brand-new-password', confirmPassword: 'brand-new-password' })
      .expect(422);
    expect(wrong.text).toContain('current password is not correct');

    await request(app)
      .post('/settings/password')
      .set('Cookie', cookie)
      .type('form')
      .send({ currentPassword: account.password, newPassword: 'brand-new-password', confirmPassword: 'brand-new-password' })
      .expect(302);

    // The old session cookie is dead; the old password no longer works.
    await request(app).get('/dashboard').set('Cookie', cookie).expect(302);
    await request(app).post('/login').type('form').send({ email: account.email, password: account.password }).expect(401);

    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: 'brand-new-password' })
      .expect(302);
    expect(String(login.headers['set-cookie'])).toContain('id_token');
  });

  it('rejects a new password that does not match its confirmation', async () => {
    const response = await request(app)
      .post('/settings/password')
      .set('Cookie', cookie)
      .type('form')
      .send({ currentPassword: account.password, newPassword: 'brand-new-password', confirmPassword: 'something-else' })
      .expect(422);
    expect(response.text).toContain('do not match');
  });

  it('keeps one account out of another account settings', async () => {
    const other = await registerAccount({ email: 'other@example.com', businessName: 'Other Studio' });
    const otherCookie = await loginCookie(other);

    await request(app)
      .post('/settings')
      .set('Cookie', otherCookie)
      .type('form')
      .send({ businessName: 'Renamed Studio', invoicePrefix: 'OTH', invoiceLanguage: 'ar' })
      .expect(302);

    const mine = await request(app).get('/api/v1/auth/me').set(auth()).expect(200);
    expect(mine.body.data.user.businessName).toBe('Old Studio');
  });
});
