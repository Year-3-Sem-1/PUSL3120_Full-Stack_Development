import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import { type AuthService, confirmCustomerPassword } from '../services/auth.js';
import { getScannedTable } from '../services/qr.js';
import { checkIn, getMySession } from '../services/table-sessions.js';
import { checkInSchema } from '../validators/table-sessions.js';

// Routes a customer's phone uses after scanning the QR code on a table.
export function qrRoutes(auth: AuthService) {
  const router = Router();
  const customerOnly = [requireAuth(auth), requireRoles('customer')];

  // Stops someone guessing the password on a phone that is already logged in.
  const checkInThrottle = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    keyGenerator: (request) => currentUser(request).id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'TOO_MANY_REQUESTS' },
  });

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

  return router;
}
