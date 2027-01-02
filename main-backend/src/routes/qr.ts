import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import { type AuthService, confirmCustomerPassword } from '../services/auth.js';
import { addCartItem, clearCart, getCart, removeCartItem, updateCartItemQuantity } from '../services/cart.js';
import {
  cancelCheckout,
  confirmAllocatedPayment,
  getActiveCheckout,
  lockCartForCheckout,
  orderAgain,
  payHostRemainder,
  restartFreeQueue,
  startCheckout,
  submitFreeQueueTurn,
  unlockCartForCheckout,
} from '../services/checkout.js';
import { getScannedTable } from '../services/qr.js';
import {
  checkIn,
  endSession,
  extendSession,
  getMyActiveSession,
  getMySession,
  joinSession,
  showStartCode,
  startDineIn,
} from '../services/table-sessions.js';
import { addCartItemSchema, updateCartItemSchema } from '../validators/cart.js';
import { queueTurnSchema, restartQueueSchema, startCheckoutSchema } from '../validators/checkout.js';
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

  // Must be registered before `/:qrToken` so "active-session" is not treated as a QR token.
  router.get('/active-session', ...customerOnly, async (request, response) => {
    response.json({ session: await getMyActiveSession(currentUser(request).id) });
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

  // Shared live cart routes for participants seated at the scanned table.
  router.get('/:qrToken/cart', ...customerOnly, async (request, response) => {
    const cart = await getCart(String(request.params.qrToken), currentUser(request).id);
    response.json({ cart });
  });

  router.post('/:qrToken/cart/items', ...customerOnly, async (request, response) => {
    const input = addCartItemSchema.parse(request.body);
    const cart = await addCartItem(String(request.params.qrToken), currentUser(request).id, input);
    response.status(201).json({ cart });
  });

  router.patch('/:qrToken/cart/items/:itemId', ...customerOnly, async (request, response) => {
    const { quantity } = updateCartItemSchema.parse(request.body);
    const cart = await updateCartItemQuantity(
      String(request.params.qrToken),
      currentUser(request).id,
      String(request.params.itemId),
      quantity,
    );
    response.json({ cart });
  });

  router.delete('/:qrToken/cart/items/:itemId', ...customerOnly, async (request, response) => {
    const cart = await removeCartItem(
      String(request.params.qrToken),
      currentUser(request).id,
      String(request.params.itemId),
    );
    response.json({ cart });
  });

  router.delete('/:qrToken/cart', ...customerOnly, async (request, response) => {
    const cart = await clearCart(String(request.params.qrToken), currentUser(request).id);
    response.json({ cart });
  });

  router.post('/:qrToken/cart/lock', ...customerOnly, async (request, response) => {
    const cart = await lockCartForCheckout(String(request.params.qrToken), currentUser(request).id);
    response.json({ cart });
  });

  router.delete('/:qrToken/cart/lock', ...customerOnly, async (request, response) => {
    const cart = await unlockCartForCheckout(String(request.params.qrToken), currentUser(request).id);
    response.json({ cart });
  });

  // Checkout, split-bill, and post-payment round reset routes.
  router.get('/:qrToken/checkout', ...customerOnly, async (request, response) => {
    const checkout = await getActiveCheckout(String(request.params.qrToken), currentUser(request).id);
    response.json({ checkout });
  });

  router.post('/:qrToken/checkout', ...customerOnly, async (request, response) => {
    const input = startCheckoutSchema.parse(request.body);
    const checkout = await startCheckout(String(request.params.qrToken), currentUser(request).id, input);
    response.status(201).json({ checkout });
  });

  router.delete('/:qrToken/checkout', ...customerOnly, async (request, response) => {
    await cancelCheckout(String(request.params.qrToken), currentUser(request).id);
    response.sendStatus(204);
  });

  router.post('/:qrToken/checkout/pay', ...customerOnly, async (request, response) => {
    const checkout = await confirmAllocatedPayment(String(request.params.qrToken), currentUser(request).id);
    response.json({ checkout });
  });

  router.post('/:qrToken/checkout/queue-turn', ...customerOnly, async (request, response) => {
    const { amountLkr } = queueTurnSchema.parse(request.body);
    const checkout = await submitFreeQueueTurn(String(request.params.qrToken), currentUser(request).id, amountLkr);
    response.json({ checkout });
  });

  router.post('/:qrToken/checkout/pay-remainder', ...customerOnly, async (request, response) => {
    const checkout = await payHostRemainder(String(request.params.qrToken), currentUser(request).id);
    response.json({ checkout });
  });

  router.post('/:qrToken/checkout/queue-restart', ...customerOnly, async (request, response) => {
    const input = restartQueueSchema.parse(request.body ?? {});
    const checkout = await restartFreeQueue(String(request.params.qrToken), currentUser(request).id, input);
    response.json({ checkout });
  });

  router.post('/:qrToken/checkout/order-again', ...customerOnly, async (request, response) => {
    const result = await orderAgain(String(request.params.qrToken), currentUser(request).id);
    response.json(result);
  });

  return router;
}
