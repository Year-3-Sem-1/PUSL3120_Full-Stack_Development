import { Router } from 'express';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import {
  addCustomerCartItem,
  endCustomerTableSession,
  getCustomerTableSession,
  getPublicTableOverview,
  joinCustomerTableSession,
  payCustomerCheckout,
  startCustomerCheckout,
  startCustomerTableSession,
} from '../services/floors.js';
import {
  customerAddItemSchema,
  customerCheckoutSchema,
  customerJoinSessionSchema,
  customerPaySchema,
  customerStartSessionSchema,
} from '../validators/floors.js';

export function tableRoutes(auth: Parameters<typeof requireAuth>[0]) {
  const router = Router();

  router.get('/qr/:slug', async (request, response) => {
    const overview = await getPublicTableOverview(request.params.slug);
    response.json(overview);
  });

  router.use('/qr/:slug', requireAuth(auth), requireRoles('customer'));

  router.get('/qr/:slug/session', async (request, response) => {
    const data = await getCustomerTableSession(request.params.slug, currentUser(request).id);
    response.json(data);
  });

  router.post('/qr/:slug/start', async (request, response) => {
    const input = customerStartSessionSchema.parse(request.body ?? {});
    const data = await startCustomerTableSession(
      request.params.slug,
      currentUser(request).id,
      input.partySize,
    );
    response.status(201).json(data);
  });

  router.post('/qr/:slug/join', async (request, response) => {
    const input = customerJoinSessionSchema.parse(request.body);
    const data = await joinCustomerTableSession(
      request.params.slug,
      currentUser(request).id,
      input.joinPin,
    );
    response.json(data);
  });

  router.post('/qr/:slug/items', async (request, response) => {
    const input = customerAddItemSchema.parse(request.body);
    const data = await addCustomerCartItem(
      request.params.slug,
      currentUser(request).id,
      input,
    );
    response.status(201).json(data);
  });

  router.post('/qr/:slug/checkout', async (request, response) => {
    const input = customerCheckoutSchema.parse(request.body);
    const data = await startCustomerCheckout(
      request.params.slug,
      currentUser(request).id,
      input.splitMode,
    );
    response.json(data);
  });

  router.post('/qr/:slug/pay', async (request, response) => {
    const input = customerPaySchema.parse(request.body);
    const data = await payCustomerCheckout(
      request.params.slug,
      currentUser(request).id,
      input.amountLkr,
    );
    response.json(data);
  });

  router.post('/qr/:slug/end', async (request, response) => {
    const data = await endCustomerTableSession(
      request.params.slug,
      currentUser(request).id,
    );
    response.json(data);
  });

  return router;
}
