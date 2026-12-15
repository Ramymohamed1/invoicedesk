import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { app, createClient, prisma, registerAccount, resetDatabase, sampleInvoice, type TestAccount } from './helpers';

const binaryParser = (res: NodeJS.ReadableStream, callback: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};

describe('session handling', () => {
  let account: TestAccount;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount({ email: 'session@example.com', password: 'password123' });
  });

  it('stops accepting a token after the user signs out', async () => {
    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: account.password })
      .expect(302);
    const cookie = String(login.headers['set-cookie']).split(';')[0];

    await request(app).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);

    await request(app).post('/logout').set('Cookie', cookie).expect(302);

    // The same cookie, still in the attacker's copy of the request, is dead.
    await request(app).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    await request(app).get('/dashboard').set('Cookie', cookie).expect(302);
  });

  it('keeps other sessions alive when a different account signs out', async () => {
    const other = await registerAccount({ email: 'other-session@example.com', password: 'password123' });

    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: account.password })
      .expect(302);
    const cookie = String(login.headers['set-cookie']).split(';')[0];

    const otherLogin = await request(app)
      .post('/login')
      .type('form')
      .send({ email: other.email, password: other.password })
      .expect(302);
    const otherCookie = String(otherLogin.headers['set-cookie']).split(';')[0];

    await request(app).post('/logout').set('Cookie', cookie).expect(302);
    await request(app).get('/api/v1/auth/me').set('Cookie', otherCookie).expect(200);
  });

  it('ignores a token signed with another secret', async () => {
    const forged = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ4In0.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
  });
});

describe('redirects and input handling', () => {
  let account: TestAccount;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount({ email: 'redirect@example.com', password: 'password123' });
  });

  it('refuses to bounce the browser to another site after login', async () => {
    for (const next of ['//evil.example', '/\\evil.example', '\\\\evil.example', 'https://evil.example', 'javascript:alert(1)']) {
      const response = await request(app)
        .post('/login')
        .type('form')
        .send({ email: account.email, password: 'password123', next })
        .expect(302);

      expect(response.headers.location).toBe('/dashboard');
    }
  });

  it('still honours a same site destination', async () => {
    const response = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: 'password123', next: '/clients' })
      .expect(302);

    expect(response.headers.location).toBe('/clients');
  });

  it('falls back to defaults instead of crashing on junk paging values', async () => {
    for (const query of ['?pageSize=abc', '?status=garbage', '?page=-4', '?page=1e999', '?pageSize=0']) {
      const response = await request(app).get(`/api/v1/invoices${query}`).set('Authorization', `Bearer ${account.token}`);
      expect(response.status, query).toBe(200);
      expect(response.body.data).toBeInstanceOf(Array);
    }
  });

  it('answers malformed JSON with 400 instead of 500', async () => {
    const response = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${account.token}`)
      .set('Content-Type', 'application/json')
      .send('{"name": ');

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/not valid JSON/i);
  });

  it('answers an oversized body with 413', async () => {
    const response = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${account.token}`)
      .send({ name: 'x', notes: 'y'.repeat(2_000_000) });

    expect(response.status).toBe(413);
  });

  it('ignores fields the client is not allowed to set', async () => {
    const client = await createClient(account);
    const created = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${account.token}`)
      .send({
        ...sampleInvoice(client.id),
        status: 'PAID',
        totalCents: 1,
        publicId: 'chosen-by-attacker',
        userId: 'someone-else',
        paidAt: '2020-01-01T00:00:00.000Z',
      })
      .expect(201);

    expect(created.body.data.status).toBe('DRAFT');
    expect(created.body.data.totalCents).toBe(77_000);
    expect(created.body.data.publicId).not.toBe('chosen-by-attacker');
    expect(created.body.data.paidAt).toBeNull();
  });

  it('escapes stored values everywhere they are printed', async () => {
    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: account.password })
      .expect(302);
    const cookie = String(login.headers['set-cookie']).split(';')[0];

    await request(app)
      .post('/clients')
      .set('Cookie', cookie)
      .type('form')
      .send({ name: '<script>window.xss=1</script>' })
      .expect(302);

    const clients = await request(app).get('/clients').set('Cookie', cookie).expect(200);
    expect(clients.text).not.toContain('<script>window.xss=1</script>');
    expect(clients.text).toContain('&lt;script&gt;window.xss=1&lt;/script&gt;');

    const dashboard = await request(app)
      .get(`/dashboard?notice=${encodeURIComponent('<img src=x onerror=alert(1)>')}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(dashboard.text).not.toContain('<img src=x onerror');
  });
});

describe('cross site form posts', () => {
  let account: TestAccount;

  beforeEach(async () => {
    await resetDatabase();
    account = await registerAccount({ email: 'csrf@example.com', password: 'password123' });
  });

  it('rejects a cookie authenticated post that came from another origin', async () => {
    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: account.password })
      .expect(302);
    const cookie = String(login.headers['set-cookie']).split(';')[0];

    const response = await request(app)
      .post('/clients')
      .set('Cookie', cookie)
      .set('Origin', 'https://evil.example')
      .type('form')
      .send({ name: 'Injected client' });

    expect(response.status).toBe(403);
    const clients = await prisma.client.count();
    expect(clients).toBe(0);
  });

  it('allows the same post from its own origin', async () => {
    const login = await request(app)
      .post('/login')
      .type('form')
      .send({ email: account.email, password: account.password })
      .expect(302);
    const cookie = String(login.headers['set-cookie']).split(';')[0];

    await request(app)
      .post('/clients')
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .type('form')
      .send({ name: 'Legit client' })
      .expect(302);

    expect(await prisma.client.count()).toBe(1);
  });
});

describe('response headers', () => {
  it('sets a content security policy and the other hardening headers', async () => {
    const response = await request(app).get('/login').expect(200);

    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['permissions-policy']).toContain('camera=()');
  });
});

describe('login rate limit', () => {
  it('stops a password guessing run', async () => {
    await resetDatabase();
    const account = await registerAccount({ email: 'limited@example.com', password: 'password123' });
    const limited = createApp({ rateLimit: true });

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 13; attempt += 1) {
      const response = await request(limited)
        .post('/api/v1/auth/login')
        .send({ email: account.email, password: 'wrong-password' });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(statuses.slice(10)).toContain(429);
  });

  it('rate limits the public invoice routes', async () => {
    await resetDatabase();
    const account = await registerAccount({ email: 'public-limited@example.com', password: 'password123' });
    const client = await createClient(account);
    const created = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${account.token}`)
      .send(sampleInvoice(client.id))
      .expect(201);
    await request(app)
      .post(`/api/v1/invoices/${created.body.data.id}/status`)
      .set('Authorization', `Bearer ${account.token}`)
      .send({ status: 'SENT' })
      .expect(200);

    const limited = createApp({ rateLimit: true });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 65; attempt += 1) {
      const response = await request(limited).get(`/i/${created.body.data.publicId}`);
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(60)).toContain(429);
  });
});
