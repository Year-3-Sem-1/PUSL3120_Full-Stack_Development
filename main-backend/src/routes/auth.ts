import { Router, type CookieOptions, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AppConfig } from '../config/env.js';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { createCustomerAccount, type AuthService } from '../services/auth.js';
import { HttpError } from '../utils/http-error.js';
import { credentials, registration } from '../validators/auth.js';

const cookieName = 'tt_refresh';

function sessionMetadata(request: Request) {
  return { userAgent: request.get('user-agent')?.slice(0, 512) ?? null, ipAddress: request.ip ?? null };
}

export function authRoutes(config: AppConfig, auth: AuthService) {
  const router = Router();
  const cookie: CookieOptions = { httpOnly: true, secure: config.production, sameSite: 'lax', path: '/api/auth' };
  const enforceOrigin: RequestHandler = (request, _response, next) => {
    if (request.get('origin') !== config.appOrigin) throw new HttpError(403, 'ORIGIN_NOT_ALLOWED');
    next();
  };
  const throttle = rateLimit({
    windowMs: 15 * 60_000, limit: 25, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'TOO_MANY_REQUESTS' },
  });
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', enforceOrigin, throttle, async (request, response) => {
    const user = await createCustomerAccount(registration.parse(request.body));
    response.status(201).json({ user });
  });

  router.post('/login', enforceOrigin, throttle, async (request, response) => {
    const { email, password } = credentials.parse(request.body);
    const session = await auth.login(email, password, sessionMetadata(request));
    response.cookie(cookieName, session.refreshToken, { ...cookie, expires: session.expiresAt });
    response.json({ user: session.user, accessToken: session.accessToken });
  });

  router.post('/customer/login', enforceOrigin, throttle, async (request, response) => {
    const { email, password } = credentials.parse(request.body);
    const session = await auth.login(email, password, sessionMetadata(request), 'customer');
    response.cookie(cookieName, session.refreshToken, { ...cookie, expires: session.expiresAt });
    response.json({ user: session.user, accessToken: session.accessToken });
  });

  router.post('/staff/login', enforceOrigin, throttle, async (request, response) => {
    const { email, password } = credentials.parse(request.body);
    const session = await auth.login(email, password, sessionMetadata(request), 'staff');
    response.cookie(cookieName, session.refreshToken, { ...cookie, expires: session.expiresAt });
    response.json({ user: session.user, accessToken: session.accessToken });
  });

  router.post('/refresh', enforceOrigin, async (request, response) => {
    const session = await auth.refresh(request.cookies?.[cookieName], sessionMetadata(request));
    response.cookie(cookieName, session.refreshToken, { ...cookie, expires: session.expiresAt });
    response.json({ user: session.user, accessToken: session.accessToken });
  });

  router.post('/logout', enforceOrigin, async (request, response) => {
    await auth.logout(request.cookies?.[cookieName]);
    response.clearCookie(cookieName, cookie);
    response.status(204).end();
  });

  router.get('/me', requireAuth(auth), (request, response) => {
    response.json({ user: currentUser(request) });
  });

  return router;
}
