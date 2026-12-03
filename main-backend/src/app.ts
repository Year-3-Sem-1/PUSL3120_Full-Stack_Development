import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { databaseIsReady } from './config/database.js';
import type { AppConfig } from './config/env.js';
import { handleError } from './middleware/errors.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { createAuthService } from './services/auth.js';

export function createApp(config: AppConfig) {
  const app = express();
  const auth = createAuthService(config);
  app.disable('x-powered-by');
  app.use(helmet(), express.json({ limit: '16kb' }), cookieParser());
  app.get('/health/live', (_request, response) => { response.json({ status: 'ok' }); });
  app.get('/health/ready', (_request, response) => {
    const ready = databaseIsReady();
    response.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
  });
  app.use('/api/auth', authRoutes(config, auth));
  app.use('/api/admin', adminRoutes(auth));
  app.use((_request, response) => { response.status(404).json({ error: 'NOT_FOUND' }); });
  app.use(handleError);
  return app;
}
