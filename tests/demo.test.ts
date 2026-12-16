import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { revokeShowcaseSessions } from '../src/lib/demo-workspace';
import { prisma, resetDatabase } from './helpers';

/** The demo behaviour only exists on an app built in demo mode. */
const demoApp = createApp({ demoMode: true });

/** Opens the home page like a first-time visitor and returns the session cookie. */
async function startWorkspace(): Promise<string> {
  const response = await request(demoApp).get('/').expect(302);
  expect(response.headers.location).toBe('/dashboard');

  const cookie = String(response.headers['set-cookie']).split(';')[0] ?? '';
  expect(cookie.startsWith('id_token=')).toBe(true);
  return cookie;
}

async function userIdOf(cookie: string): Promise<string> {
  const response = await request(demoApp).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
  return response.body.data.user.id as string;
}

describe('demo mode', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('hands a first-time visitor a workspace with sample data', async () => {
    const cookie = await startWorkspace();

    const dashboard = await request(demoApp).get('/dashboard').set('Cookie', cookie).expect(200);
    expect(dashboard.text).toContain('INV-0001');
    expect(dashboard.text).toContain('Reset demo data');

    const userId = await userIdOf(cookie);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.email).toMatch(/^guest-[0-9a-f]+@demo\.invoicedesk\.dev$/);
    expect(await prisma.client.count({ where: { userId } })).toBe(3);
    expect(await prisma.invoice.count({ where: { userId } })).toBe(3);
  });

  it('keeps two visitors apart', async () => {
    const first = await startWorkspace();
    const second = await startWorkspace();

    await request(demoApp).post('/api/v1/clients').set('Cookie', first).send({ name: 'First Only' }).expect(201);

    const mine = await request(demoApp).get('/api/v1/clients').set('Cookie', first).expect(200);
    const theirs = await request(demoApp).get('/api/v1/clients').set('Cookie', second).expect(200);
    const names = (response: { body: { data: { name: string }[] } }) => response.body.data.map((client) => client.name);

    expect(names(mine)).toContain('First Only');
    expect(names(theirs)).not.toContain('First Only');
    expect(await userIdOf(first)).not.toBe(await userIdOf(second));
  });

  it('lets a visitor create an invoice and open it', async () => {
    const cookie = await startWorkspace();
    const clients = await request(demoApp).get('/api/v1/clients').set('Cookie', cookie).expect(200);
    const clientId = clients.body.data[0].id as string;

    const created = await request(demoApp)
      .post('/api/v1/invoices')
      .set('Cookie', cookie)
      .send({
        clientId,
        issueDate: '2026-12-16',
        dueDate: '2026-12-30',
        taxRate: 10,
        notes: 'Made in the demo.',
        items: [{ description: 'Landing page', quantity: 2, unitPrice: 100 }],
      })
      .expect(201);

    const invoiceId = created.body.data.id as string;
    const page = await request(demoApp).get(`/invoices/${invoiceId}`).set('Cookie', cookie).expect(200);
    expect(page.text).toContain('INV-0004');
    expect(page.text).toContain('Landing page');
  });

  it('resets only the workspace of the visitor who asks', async () => {
    const mine = await startWorkspace();
    const other = await startWorkspace();
    await request(demoApp).post('/api/v1/clients').set('Cookie', mine).send({ name: 'Temporary' }).expect(201);

    await request(demoApp).post('/demo/reset').set('Cookie', mine).expect(302);

    const myId = await userIdOf(mine);
    const otherId = await userIdOf(other);
    expect(await prisma.client.count({ where: { userId: myId } })).toBe(3);
    expect(await prisma.invoice.count({ where: { userId: myId } })).toBe(3);
    expect(await prisma.client.count({ where: { userId: otherId } })).toBe(3);

    const dashboard = await request(demoApp).get('/dashboard').set('Cookie', mine).expect(200);
    expect(dashboard.text).toContain('INV-0001');
  });

  it('serves a public invoice link to a visitor with no session', async () => {
    const cookie = await startWorkspace();
    const userId = await userIdOf(cookie);
    const sent = await prisma.invoice.findFirstOrThrow({ where: { userId, status: 'SENT' } });

    const page = await request(demoApp).get(`/i/${sent.publicId}`).expect(200);
    expect(page.text).toContain(sent.number);
  });

  it('closes password sign-in', async () => {
    await request(demoApp)
      .post('/login')
      .type('form')
      .send({ email: 'demo@invoicedesk.dev', password: 'demo1234' })
      .expect(302)
      .expect('location', '/');

    await request(demoApp)
      .post('/api/v1/auth/login')
      .send({ email: 'demo@invoicedesk.dev', password: 'demo1234' })
      .expect(403);

    await request(demoApp).get('/login').expect(302).expect('location', '/');
  });

  it('retires sessions held for the showcase account', async () => {
    const showcase = await prisma.user.create({
      data: { email: 'demo@invoicedesk.dev', passwordHash: 'not-a-real-hash', businessName: 'Showcase' },
      select: { id: true, tokenVersion: true },
    });
    const cookie = await startWorkspace();
    const guestId = await userIdOf(cookie);

    await revokeShowcaseSessions();

    const showcaseAfter = await prisma.user.findUniqueOrThrow({ where: { id: showcase.id } });
    expect(showcaseAfter.tokenVersion).toBe(showcase.tokenVersion + 1);

    const guestAfter = await prisma.user.findUniqueOrThrow({ where: { id: guestId } });
    expect(guestAfter.tokenVersion).toBe(0);
  });

  it('turns a deep link into a workspace', async () => {
    const deepLink = await request(demoApp).get('/settings').expect(302);
    expect(deepLink.headers.location).toBe('/?next=%2Fsettings');

    const started = await request(demoApp).get('/?next=%2Fsettings').expect(302);
    expect(started.headers.location).toBe('/settings');
    const cookie = String(started.headers['set-cookie']).split(';')[0] ?? '';

    await request(demoApp).get('/settings').set('Cookie', cookie).expect(200);
  });
});
