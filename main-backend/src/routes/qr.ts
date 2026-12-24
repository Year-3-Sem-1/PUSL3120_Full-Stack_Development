import { Router } from 'express';
import { getScannedTable } from '../services/qr.js';

// Routes a customer's phone uses after scanning the QR code on a table.
export function qrRoutes() {
  const router = Router();

  // Public: guests can see the table and browse the menu before logging in.
  router.get('/:qrToken', async (request, response) => {
    response.json({ table: await getScannedTable(request.params.qrToken) });
  });

  return router;
}
