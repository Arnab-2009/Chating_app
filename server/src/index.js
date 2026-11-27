import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { createServerApp } from './app.js';

const { httpServer } = createServerApp();

async function start() {
  // Ensure stale online flags from unexpected shutdowns are cleared on boot
  await prisma.user.updateMany({
    where: { isOnline: true },
    data: { isOnline: false },
  });

  httpServer.listen(env.port, () => {
    console.log(`PulseChat server listening on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
