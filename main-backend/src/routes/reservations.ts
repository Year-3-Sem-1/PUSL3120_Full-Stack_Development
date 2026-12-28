import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Mailer } from '../mail/mailer.js';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import type { AuthService } from '../services/auth.js';
import {
  confirmReservation,
  findFreeTables,
  listBookingTimes,
  resendReservationCode,
  startReservation,
} from '../services/reservations.js';
import { confirmReservationSchema, freeTablesSchema, startReservationSchema } from '../validators/reservations.js';

// Routes customers use to book a table from the website.
export function reservationRoutes(auth: AuthService, mailer: Mailer) {
  const router = Router();
  router.use(requireAuth(auth), requireRoles('customer'));

  // Each booking sends an email, so limit how many one customer can start.
  const startThrottle = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    keyGenerator: (request) => currentUser(request).id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'TOO_MANY_REQUESTS' },
  });

  router.get('/times', async (_request, response) => {
    response.json(await listBookingTimes());
  });

  router.get('/free-tables', async (request, response) => {
    const input = freeTablesSchema.parse(request.query);
    response.json({ tables: await findFreeTables({ ...input, customerId: currentUser(request).id }) });
  });

  router.post('/', startThrottle, async (request, response) => {
    const input = startReservationSchema.parse(request.body);
    const reservation = await startReservation({ ...input, customer: currentUser(request) }, mailer);
    response.status(201).json({ reservation });
  });

  router.post('/:id/resend-code', async (request, response) => {
    await resendReservationCode({ visitId: String(request.params.id), customer: currentUser(request) }, mailer);
    response.status(202).json({ status: 'sent' });
  });

  router.post('/:id/confirm', async (request, response) => {
    const { code } = confirmReservationSchema.parse(request.body);
    const reservation = await confirmReservation({
      visitId: String(request.params.id),
      customer: currentUser(request),
      code,
    });
    response.json({ reservation });
  });

  return router;
}
