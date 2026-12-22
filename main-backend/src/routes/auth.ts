import { Router, type CookieOptions, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AppConfig } from '../config/env.js';
import type { Mailer } from '../mail/mailer.js';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import type { Role, StaffRole } from '../model/accounts.js';
import type { AccountType } from '../model/refresh-token.js';
import {
  createCustomerAccount,
  resendVerificationOtp,
  verifyCustomerEmail,
  type AuthService,
} from '../services/auth.js';
import { HttpError } from '../utils/http-error.js';
import { credentials, emailVerification, registration, resendVerification } from '../validators/auth.js';

const cookieNames = {
  default: 'tt_refresh',
  customer: 'tt_refresh_customer',
  staff: 'tt_refresh_staff',
  admin: 'tt_refresh_admin',
  kitchen: 'tt_refresh_kitchen',
  qr: 'tt_refresh_qr',
} as const;
type ClientId = keyof typeof cookieNames;
const clientIds = new Set<string>(Object.keys(cookieNames));
// Browsers share cookies across ports, so four clients on the same API host
// would otherwise overwrite one another's refresh token. Each client sends this
// header on refresh/logout to select its own cookie. Login always uses the
// cookie fixed by its route, so a caller cannot overwrite another app's cookie.
const clientHeader = 'x-restora-client';
const resolveClient = (request: Request): ClientId => {
  const value = request.get(clientHeader)?.trim().toLowerCase();
  return value && clientIds.has(value) ? (value as ClientId) : 'default';
};
// Refresh must return the same role the login endpoint accepts. The client also
// checks this, but enforcing it here means a cookie copied between clients is
// rejected and revoked instead of briefly becoming an access token.
const clientRoles: Record<ClientId, readonly Role[] | null> = {
  default: null,
  customer: ['customer'],
  staff: ['kitchen', 'admin'],
  admin: ['admin'],
  kitchen: ['kitchen'],
  qr: ['kitchen', 'admin'],
};

function sessionMetadata(request: Request) {
  return { userAgent: request.get('user-agent')?.slice(0, 512) ?? null, ipAddress: request.ip ?? null };
}

export function authRoutes(config: AppConfig, auth: AuthService, mailer: Mailer) {
  const router = Router();
  const cookie: CookieOptions = {
    httpOnly: true,
    secure: config.production || config.cookieSameSite === 'none',
    sameSite: config.cookieSameSite,
    path: '/api/auth',
  };
  const allowedOrigins = new Set(config.appOrigins);
  const enforceOrigin: RequestHandler = (request, _response, next) => {
    // Browsers send Origin on cross-origin POSTs, so a present but unknown
    // origin is rejected. A missing Origin is allowed for same-origin proxies
    // and non-browser clients such as curl.
    const origin = request.get('origin');
    if (origin && !allowedOrigins.has(origin)) throw new HttpError(403, 'ORIGIN_NOT_ALLOWED');
    next();
  };
  const throttle = rateLimit({
    windowMs: 15 * 60_000,
    limit: 25,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'TOO_MANY_REQUESTS' },
  });
  // Refresh and logout are cheap to send but each refresh rotates a token in a
  // transaction. A separate, higher limit stops unauthenticated database churn
  // without interfering with normal tab or polling behaviour.
  const sessionThrottle = rateLimit({
    windowMs: 15 * 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'TOO_MANY_REQUESTS' },
  });
  // OTP verification is brute-force sensitive, so it gets its own tighter limit.
  const verificationThrottle = rateLimit({
    windowMs: 15 * 60_000,
    limit: 15,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'TOO_MANY_REQUESTS' },
  });
  // Each client calls the endpoint for its own role so a kitchen account cannot
  // sign in through the admin endpoint and vice versa. A wrong role returns the
  // same 401 as a wrong password so the response does not reveal the account.
  const login =
    (client: ClientId, scope?: AccountType, roles?: readonly StaffRole[]): RequestHandler =>
    async (request, response) => {
      const { email, password } = credentials.parse(request.body);
      const session = await auth.login(email, password, sessionMetadata(request), scope, roles);
      response.cookie(cookieNames[client], session.refreshToken, { ...cookie, expires: session.expiresAt });
      response.json({ user: session.user, accessToken: session.accessToken });
    };
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', enforceOrigin, throttle, async (request, response) => {
    const result = await createCustomerAccount(registration.parse(request.body), mailer);
    response.status(201).json(result);
  });

  router.post('/customer/verify-otp', enforceOrigin, verificationThrottle, async (request, response) => {
    const user = await verifyCustomerEmail(emailVerification.parse(request.body));
    response.json({ user });
  });

  router.post('/customer/resend-otp', enforceOrigin, verificationThrottle, async (request, response) => {
    const { email } = resendVerification.parse(request.body);
    await resendVerificationOtp(email, mailer);
    response.status(202).json({ status: 'sent' });
  });

  router.post('/login', enforceOrigin, throttle, login('default'));
  router.post('/customer/login', enforceOrigin, throttle, login('customer', 'customer'));
  router.post('/staff/login', enforceOrigin, throttle, login('staff', 'staff'));
  router.post('/admin/login', enforceOrigin, throttle, login('admin', 'staff', ['admin']));
  router.post('/kitchen/login', enforceOrigin, throttle, login('kitchen', 'staff', ['kitchen']));
  // The QR table display runs in the restaurant and signs in with a staff
  // account, matching the staff login rules.
  router.post('/qr/login', enforceOrigin, throttle, login('qr', 'staff'));

  router.post('/refresh', enforceOrigin, sessionThrottle, async (request, response) => {
    const client = resolveClient(request);
    const session = await auth.refresh(request.cookies?.[cookieNames[client]], sessionMetadata(request));
    const allowedRoles = clientRoles[client];
    if (allowedRoles && !allowedRoles.includes(session.user.role)) {
      await auth.logout(session.refreshToken);
      throw new HttpError(401, 'AUTHENTICATION_REQUIRED');
    }
    response.cookie(cookieNames[client], session.refreshToken, { ...cookie, expires: session.expiresAt });
    response.json({ user: session.user, accessToken: session.accessToken });
  });

  router.post('/logout', enforceOrigin, sessionThrottle, async (request, response) => {
    const client = resolveClient(request);
    await auth.logout(request.cookies?.[cookieNames[client]]);
    response.clearCookie(cookieNames[client], cookie);
    response.status(204).end();
  });

  router.get('/me', requireAuth(auth), (request, response) => {
    response.json({ user: currentUser(request) });
  });

  return router;
}
