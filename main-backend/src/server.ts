import { once } from 'node:events';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { loadConfig } from './config/env.js';
import { createAuthService } from './services/auth.js';
import { clearAllQueueTimers, handleCustomerSocketDisconnect } from './services/checkout.js';
import { releaseNoShows } from './services/table-sessions.js';
import { onCustomerDisconnected, startSockets } from './sockets/index.js';
import { logger } from './utils/logger.js';

const noShowCheckMs = 30_000;

try {
  const config = loadConfig();
  await connectDatabase(config.mongoUri);
  const server = createApp(config).listen(config.port);
  const sockets = startSockets(server, createAuthService(config));
  onCustomerDisconnected((customerId) => {
    void handleCustomerSocketDisconnect(customerId).catch((error) =>
      logger.error({ err: error }, 'Disconnect queue turn advance failed'),
    );
  });
  await once(server, 'listening');
  console.log(`Restora API listening on port ${config.port}`);

  // Everything is decided from the times in the database, so nothing is lost if the server restarts.
  const checkNoShows = () => releaseNoShows().catch((error) => logger.error({ err: error }, 'No-show check failed'));
  void checkNoShows();
  const noShowTimer = setInterval(checkNoShows, noShowCheckMs);

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(noShowTimer);
    clearAllQueueTimers();
    const deadline = setTimeout(() => process.exit(1), 10_000);
    deadline.unref();
    // Disconnects every socket, then closes the HTTP server too.
    void sockets.close((error) => {
      if (error) process.exitCode = 1;
      void disconnectDatabase().catch(() => {
        process.exitCode = 1;
      });
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error('Backend startup failed:', error instanceof Error ? error.message : 'Unexpected error');
  await disconnectDatabase();
  process.exitCode = 1;
}
