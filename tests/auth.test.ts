import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, prisma, registerAccount, resetDatabase } from './helpers';

describe('auth', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('registers a user and returns a token', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({ businessName: 'Northwind Studio', email: 'owner@northwind.test', password: 'password123' })
      .expect(201);

    expect(response.body.data.token).toEqual(expect.any(String));
    expect(response.body.data.user).toMatchObject({
      email: 'owner@northwind.test',
      businessName: 'Northwind Studio',
      currency: 'USD',
    });
    expect(response.body.data.user.passwordHash).toBeUndefined();
  });

  it('stores the password as a bcrypt hash', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ businessName: 'Northwind Studio', email: 'owner@northwind.test', password: 'password123' })
      .expect(201);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@northwind.test' } });
    expect(stored.passwordHash).not.toBe('password123');
    expect(stored.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rejects a duplicate email', async () => {
    await registerAccount({ email: 'dup@example.com' });

    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({ businessName: 'Second Studio', email: 'dup@example.com', password: 'password123' })
      .expect(409);

    expect(response.body.error.message).toMatch(/already exists/i);
  });

  it('rejects a short password with field level errors', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({ businessName: 'Northwind Studio', email: 'owner@northwind.test', password: 'short' })
      .expect(422);

    expect(response.body.error.details).toContainEqual({
      field: 'password',
      message: expect.stringMatching(/at least 8/i),
    });
  });

  it('logs in with valid credentials and rejects a wrong password', async () => {
    const account = await registerAccount({ email: 'login@example.com', password: 'password123' });

    const ok = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'password123' })
      .expect(200);
    expect(ok.body.data.user.id).toBe(account.user.id);

    const bad = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'wrong-password' })
      .expect(401);
    expect(bad.body.error.message).toMatch(/incorrect email or password/i);
  });

  it('returns the current user for a valid token and 401 without one', async () => {
    const account = await registerAccount({ email: 'me@example.com' });

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${account.token}`)
      .expect(200);
    expect(me.body.data.user.email).toBe('me@example.com');

    await request(app).get('/api/v1/auth/me').expect(401);
    await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer not-a-real-token').expect(401);
  });

  it('sets a session cookie on the login page form post', async () => {
    await registerAccount({ email: 'cookie@example.com', password: 'password123' });

    const response = await request(app)
      .post('/login')
      .type('form')
      .send({ email: 'cookie@example.com', password: 'password123' })
      .expect(302);

    expect(response.headers.location).toBe('/dashboard');
    const cookie = response.headers['set-cookie'];
    expect(String(cookie)).toContain('id_token=');
    expect(String(cookie)).toContain('HttpOnly');
  });

  it('redirects to the login page when the dashboard is opened without a session', async () => {
    const response = await request(app).get('/dashboard').expect(302);
    expect(response.headers.location).toContain('/login');
  });
});
