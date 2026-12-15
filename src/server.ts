import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './models/prisma';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`InvoiceDesk running at http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`\n${signal} received, shutting down.`);
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
