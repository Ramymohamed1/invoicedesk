import { createApp } from './app';
import { env } from './config/env';
import { revokeShowcaseSessions, sweepGuests } from './lib/demo-workspace';
import { prisma } from './models/prisma';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`InvoiceDesk running at http://localhost:${env.PORT} (${env.NODE_ENV})`);
  if (env.demoMode) {
    console.log('Demo mode: every visitor gets a workspace of their own. Set DEMO_MODE=false to turn it off.');
    // A cookie issued while sign-in was still open would otherwise reach the
    // showcase account. Retire them all on every start.
    void revokeShowcaseSessions()
      .then((count: number) => {
        if (count > 0) console.log('Retired every session held for the showcase account.');
      })
      .catch((error: unknown) => console.error('Could not retire the showcase sessions', error));
    scheduleGuestSweep();
  }
});

/**
 * Guest workspaces are disposable, so the ones nobody came back to are deleted
 * instead of kept forever. The timers are unref'd so they never hold the
 * process open, and a failed sweep must not take the app down.
 */
function scheduleGuestSweep(): void {
  const run = (): void => {
    void sweepGuests()
      .then((count: number) => {
        if (count > 0) console.log(`Removed ${count} demo workspace${count === 1 ? '' : 's'} nobody came back to.`);
      })
      .catch((error: unknown) => console.error('Demo workspace sweep failed', error));
  };

  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}

async function shutdown(signal: string): Promise<void> {
  console.log(`\n${signal} received, shutting down.`);
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
