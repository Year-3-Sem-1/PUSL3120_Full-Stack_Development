import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { databaseIsReady } from './config/database.js';
import type { AppConfig } from './config/env.js';
import { createMailer, type Mailer } from './mail/mailer.js';
import { handleError } from './middleware/errors.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { publicMenuRoutes } from './routes/public-menu.js';
import { publicSettingsRoutes } from './routes/public-settings.js';
import { qrRoutes } from './routes/qr.js';
import { reservationRoutes } from './routes/reservations.js';
import { tableDisplayRoutes } from './routes/table-display.js';
import { takeawayRoutes } from './routes/takeaway.js';
import { createAuthService } from './services/auth.js';

export function createApp(config: AppConfig, mailer: Mailer = createMailer(config.smtp)) {
  const app = express();
  const auth = createAuthService(config);
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy > 0 ? config.trustProxy : false);
  app.use(helmet());
  app.use('/api', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '16kb' }), cookieParser());
  app.get('/health/live', (_request, response) => {
    response.json({ status: 'ok' });
  });
  app.get('/health/ready', (_request, response) => {
    const ready = databaseIsReady();
    response.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
  });
  app.use('/api/auth', authRoutes(config, auth, mailer));
  app.use('/api/menu', publicMenuRoutes());
  app.use('/api/settings', publicSettingsRoutes());
  app.use('/api/admin', adminRoutes(config, auth));
  app.use('/api/table-display', tableDisplayRoutes(auth));
  app.use('/api/qr', qrRoutes(auth));
  app.use('/api/reservations', reservationRoutes(auth, mailer));
  app.use('/api/takeaway', takeawayRoutes(auth));
  app.use((_request, response) => {
    response.status(404).json({ error: 'NOT_FOUND' });
  });
  app.use(handleError);
  return app;
}
