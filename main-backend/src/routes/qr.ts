import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import { type AuthService, confirmCustomerPassword } from '../services/auth.js';
import { getScannedTable } from '../services/qr.js';
import {
  checkIn,
  endSession,
  extendSession,
  getMySession,
  joinSession,
  showStartCode,
  startDineIn,
} from '../services/table-sessions.js';
import { checkInSchema, joinSessionSchema, startDineInSchema } from '../validators/table-sessions.js';

// Routes a customer's phone uses after scanning the QR code on a table.
export function qrRoutes(auth: AuthService) {
  const router = Router();
  const customerOnly = [requireAuth(auth), requireRoles('customer')];

  const throttlePerCustomer = (options: { skipSuccessfulRequests?: boolean } = {}) =>
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      keyGenerator: (request) => currentUser(request).id,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'TOO_MANY_REQUESTS' },
      ...options,
    });
  // Stops someone guessing the password on a phone that is already logged in.
  const checkInThrottle = throttlePerCustomer();
  const startCodeThrottle = throttlePerCustomer();
  // Stops someone guessing the code on the tablet. Only wrong tries count.
  const startThrottle = throttlePerCustomer({ skipSuccessfulRequests: true });
  const joinThrottle = throttlePerCustomer({ skipSuccessfulRequests: true });

  // Public: guests can see the table and browse the menu before logging in.
  router.get('/:qrToken', async (request, response) => {
    response.json({ table: await getScannedTable(request.params.qrToken) });
  });

  router.get('/:qrToken/session', ...customerOnly, async (request, response) => {
    response.json({ session: await getMySession(String(request.params.qrToken), currentUser(request).id) });
  });

  router.post('/:qrToken/check-in', ...customerOnly, checkInThrottle, async (request, response) => {
    const { password } = checkInSchema.parse(request.body);
    const customer = currentUser(request);
    // Asked every time, because the phone may already be logged in to someone else's account.
    await confirmCustomerPassword(customer.id, password);
    response.json({ session: await checkIn({ qrToken: String(request.params.qrToken), customer }) });
  });

  // The code itself is never sent to the phone. It has to be read from the tablet.
  router.post('/:qrToken/start-code', ...customerOnly, startCodeThrottle, async (request, response) => {
    response.json(await showStartCode(String(request.params.qrToken)));
  });

  router.post('/:qrToken/start', ...customerOnly, startThrottle, async (request, response) => {
    const input = startDineInSchema.parse(request.body);
    const customer = currentUser(request);
    const session = await startDineIn({ ...input, qrToken: String(request.params.qrToken), customer });
    response.status(201).json({ session });
  });

  router.post('/:qrToken/join', ...customerOnly, joinThrottle, async (request, response) => {
    const { pin } = joinSessionSchema.parse(request.body);
    const customer = currentUser(request);
    response.json({ session: await joinSession({ qrToken: String(request.params.qrToken), customer, pin }) });
  });

  router.post('/:qrToken/extend', ...customerOnly, async (request, response) => {
    const input = { qrToken: String(request.params.qrToken), customerId: currentUser(request).id };
    response.json({ session: await extendSession(input) });
  });

  router.post('/:qrToken/end', ...customerOnly, async (request, response) => {
    await endSession({ qrToken: String(request.params.qrToken), customerId: currentUser(request).id });
    response.sendStatus(204);
  });

  return router;
}
