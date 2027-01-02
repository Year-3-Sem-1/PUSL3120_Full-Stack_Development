import { Router } from 'express';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import type { AuthService } from '../services/auth.js';
import {
  addTakeawayCartItem,
  clearTakeawayCart,
  createTakeawaySession,
  deleteTakeawaySession,
  getOrJoinTakeawaySession,
  getPublicTakeawayOverview,
  listMyTakeaways,
  lockTakeawayCart,
  payTakeawayOrder,
  removeTakeawayCartItem,
  removeTakeawayOrderFromHistory,
  unlockTakeawayCart,
  updateTakeawayCartItem,
} from '../services/takeaway.js';
import { addCartItemSchema, updateCartItemSchema } from '../validators/cart.js';

export function takeawayRoutes(auth: AuthService) {
  const router = Router();
  const customerOnly = [requireAuth(auth), requireRoles('customer')];

  router.post('/', ...customerOnly, async (request, response) => {
    const session = await createTakeawaySession(currentUser(request));
    response.status(201).json({ session });
  });

  router.get('/mine', ...customerOnly, async (request, response) => {
    response.json(await listMyTakeaways(currentUser(request).id));
  });

  router.delete('/orders/:orderId', ...customerOnly, async (request, response) => {
    await removeTakeawayOrderFromHistory(String(request.params.orderId), currentUser(request).id);
    response.sendStatus(204);
  });

  router.get('/:code', async (request, response) => {
    response.json({ takeaway: await getPublicTakeawayOverview(String(request.params.code)) });
  });

  router.get('/:code/session', ...customerOnly, async (request, response) => {
    const session = await getOrJoinTakeawaySession(String(request.params.code), currentUser(request));
    response.json({ session });
  });

  router.post('/:code/items', ...customerOnly, async (request, response) => {
    const input = addCartItemSchema.parse(request.body);
    const cart = await addTakeawayCartItem(String(request.params.code), currentUser(request).id, input);
    response.status(201).json({ cart });
  });

  router.patch('/:code/items/:itemId', ...customerOnly, async (request, response) => {
    const { quantity } = updateCartItemSchema.parse(request.body);
    const cart = await updateTakeawayCartItem(
      String(request.params.code),
      currentUser(request).id,
      String(request.params.itemId),
      quantity,
    );
    response.json({ cart });
  });

  router.delete('/:code/items/:itemId', ...customerOnly, async (request, response) => {
    const cart = await removeTakeawayCartItem(
      String(request.params.code),
      currentUser(request).id,
      String(request.params.itemId),
    );
    response.json({ cart });
  });

  router.delete('/:code/cart', ...customerOnly, async (request, response) => {
    const cart = await clearTakeawayCart(String(request.params.code), currentUser(request).id);
    response.json({ cart });
  });

  router.post('/:code/lock', ...customerOnly, async (request, response) => {
    const cart = await lockTakeawayCart(String(request.params.code), currentUser(request).id);
    response.json({ cart });
  });

  router.delete('/:code/lock', ...customerOnly, async (request, response) => {
    const cart = await unlockTakeawayCart(String(request.params.code), currentUser(request).id);
    response.json({ cart });
  });

  router.post('/:code/pay', ...customerOnly, async (request, response) => {
    const receipt = await payTakeawayOrder(String(request.params.code), currentUser(request).id);
    response.json({ receipt });
  });

  router.delete('/:code', ...customerOnly, async (request, response) => {
    await deleteTakeawaySession(String(request.params.code), currentUser(request).id);
    response.sendStatus(204);
  });

  return router;
}
