import { Router } from 'express';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import { currentDeviceTable, requireDevice } from '../middleware/device.js';
import type { AuthService } from '../services/auth.js';
import { listPairableTables, pairTableDevice, todaysReservation } from '../services/table-display.js';
import { notifyTableChanged } from '../sockets/index.js';
import { pairDeviceSchema } from '../validators/table-display.js';

// Routes for the tablet that stands on each table. Pairing is done once by a
// signed-in staff member (the `qr` auth client); afterwards the tablet uses
// only its device token and no staff login remains on it.
export function tableDisplayRoutes(auth: AuthService) {
  const router = Router();
  const staffOnly = [requireAuth(auth), requireRoles('kitchen', 'admin')];

  router.get('/tables', ...staffOnly, async (_request, response) => {
    response.json({ tables: await listPairableTables() });
  });

  router.post('/pair', ...staffOnly, async (request, response) => {
    const input = pairDeviceSchema.parse(request.body);
    const paired = await pairTableDevice({ ...input, staffUserId: currentUser(request).id });
    // A tablet that was already paired with this table finds out it was replaced.
    notifyTableChanged(input.tableId);
    response.status(201).json(paired);
  });

  router.get('/me', requireDevice, async (request, response) => {
    const table = currentDeviceTable(request);
    response.json({ table, reservation: await todaysReservation(table.id), pairedAt: request.devicePairedAt });
  });

  return router;
}
