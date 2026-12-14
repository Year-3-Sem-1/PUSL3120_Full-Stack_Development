import { once } from 'node:events';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { loadConfig } from './config/env.js';

try {
  const config = loadConfig();
  await connectDatabase(config.mongoUri);
  const server = createApp(config).listen(config.port);
  await once(server, 'listening');
  console.log(`Restora API listening on port ${config.port}`);

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 10_000);
    deadline.unref();
    server.close((error) => {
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
