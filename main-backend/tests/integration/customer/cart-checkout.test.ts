import { randomBytes } from 'node:crypto';
import request from 'supertest';
import {
  Cart,
  Checkout,
  Customer,
  DiningTable,
  MenuCategory,
  MenuItem,
  Order,
  RefreshToken,
  RestaurantSettings,
  TableVisit,
  User,
} from '../../../src/model/index.js';
import { customerToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('cart_chk', [
  User,
  Customer,
  RefreshToken,
  DiningTable,
  TableVisit,
  Cart,
  Checkout,
  Order,
  MenuCategory,
  MenuItem,
  RestaurantSettings,
]);

const newToken = () => randomBytes(32).toString('base64url');

let burgerId: string;
let sodaId: string;
let soldOutId: string;

async function signIn(name: string) {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOneAndUpdate({ email }, { $set: { name } }, { returnDocument: 'after' })
    .orFail()
    .exec();
  return { id: customer.id as string, name: customer.name, token };
}

async function startSeatedGroup() {
  const host = await signIn('Sandev');
  const friend = await signIn('Dineth');
  const qrToken = newToken();
  const table = await createTable({ tableType: 'walk-in', capacity: 4, qrToken });

  await request(app).post(`/api/qr/${qrToken}/start-code`).set('Authorization', `Bearer ${host.token}`).expect(200);
  const code = String((await DiningTable.findById(table.id).orFail().exec()).startCode);
  const started = await request(app)
    .post(`/api/qr/${qrToken}/start`)
    .set('Authorization', `Bearer ${host.token}`)
    .send({ code, partySize: 2 })
    .expect(201);

  const pin = started.body.session.joinPin as string;
  await request(app)
    .post(`/api/qr/${qrToken}/join`)
    .set('Authorization', `Bearer ${friend.token}`)
    .send({ pin })
    .expect(200);

  return { host, friend, qrToken, table };
}

beforeAll(async () => {
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', defaultVisitMinutes: 120 });
  const category = await MenuCategory.create({ name: 'Mains', slug: 'mains', isActive: true });
  const burger = await MenuItem.create({
    categoryId: category._id,
    name: 'Crispy Burger',
    priceLkr: 1500,
    isAvailable: true,
  });
  const soda = await MenuItem.create({
    categoryId: category._id,
    name: 'Lime Soda',
    priceLkr: 500,
    isAvailable: true,
  });
  const soldOut = await MenuItem.create({
    categoryId: category._id,
    name: 'Sold Out Steak',
    priceLkr: 4000,
    isAvailable: false,
  });
  burgerId = burger.id;
  sodaId = soda.id;
  soldOutId = soldOut.id;
});

describe('shared dine-in cart', () => {
  it('tracks server-side pricing and per-member quantity shares across guests', async () => {
    const { host, friend, qrToken } = await startSeatedGroup();
    const outsider = await signIn('Outsider');

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ menuItemId: burgerId, quantity: 1 })
      .expect(403);

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: soldOutId, quantity: 1 })
      .expect(409);

    const added = await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: burgerId, quantity: 1 })
      .expect(201);

    const burgerCartItemId = added.body.cart.items[0].id as string;
    expect(added.body.cart.totalAmountLkr).toBe(1500);

    const bumped = await request(app)
      .patch(`/api/qr/${qrToken}/cart/items/${burgerCartItemId}`)
      .set('Authorization', `Bearer ${friend.token}`)
      .send({ quantity: 2 })
      .expect(200);

    expect(bumped.body.cart.totalAmountLkr).toBe(3000);
    expect(bumped.body.cart.items[0].shares).toEqual([
      { customerId: host.id, name: 'Sandev', quantity: 1, amountLkr: 1500 },
      { customerId: friend.id, name: 'Dineth', quantity: 1, amountLkr: 1500 },
    ]);

    const active = await request(app)
      .get('/api/qr/active-session')
      .set('Authorization', `Bearer ${friend.token}`)
      .expect(200);
    expect(active.body.session.qrToken).toBe(qrToken);
    expect(active.body.session.itemCount).toBe(2);

    const removed = await request(app)
      .delete(`/api/qr/${qrToken}/cart/items/${burgerCartItemId}`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(removed.body.cart.items).toHaveLength(0);
  });

  it('handles simultaneous item additions from two guests without VersionError', async () => {
    const { host, friend, qrToken } = await startSeatedGroup();

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/qr/${qrToken}/cart/items`)
        .set('Authorization', `Bearer ${host.token}`)
        .send({ menuItemId: burgerId, quantity: 1 }),
      request(app)
        .post(`/api/qr/${qrToken}/cart/items`)
        .set('Authorization', `Bearer ${friend.token}`)
        .send({ menuItemId: sodaId, quantity: 1 }),
    ]);

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);

    const finalCart = await request(app)
      .get(`/api/qr/${qrToken}/cart`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(finalCart.body.cart.items).toHaveLength(2);
    expect(finalCart.body.cart.totalAmountLkr).toBe(2000);
  });

  it('never drops a friend item added concurrently with starting checkout', async () => {
    const { host, friend, qrToken } = await startSeatedGroup();

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: sodaId, quantity: 1 })
      .expect(201);

    const [friendAdd, hostCheckout] = await Promise.all([
      request(app)
        .post(`/api/qr/${qrToken}/cart/items`)
        .set('Authorization', `Bearer ${friend.token}`)
        .send({ menuItemId: burgerId, quantity: 1 }),
      request(app)
        .post(`/api/qr/${qrToken}/checkout`)
        .set('Authorization', `Bearer ${host.token}`)
        .send({ splitMode: 'free-queue' }),
    ]);

    expect(hostCheckout.status).toBe(201);
    const itemsSum = (hostCheckout.body.checkout.items as Array<{ lineTotalLkr: number }>).reduce(
      (sum, item) => sum + item.lineTotalLkr,
      0,
    );
    expect(hostCheckout.body.checkout.totalAmountLkr).toBe(itemsSum);

    if (friendAdd.status === 201) {
      expect(hostCheckout.body.checkout.totalAmountLkr).toBe(2000);
      expect(hostCheckout.body.checkout.items).toHaveLength(2);
    } else {
      expect(friendAdd.status).toBe(409);
      expect(friendAdd.body.error).toBe('CART_IN_CHECKOUT');
      expect(hostCheckout.body.checkout.totalAmountLkr).toBe(500);
    }
  });
});

describe('checkout, split payment, order creation and multi-round', () => {
  it('locks cart, blocks endSession during checkout, handles idempotent pay, creates Order, and supports Order Again', async () => {
    const { host, friend, qrToken } = await startSeatedGroup();

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: burgerId, quantity: 1 })
      .expect(201);

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${friend.token}`)
      .send({ menuItemId: sodaId, quantity: 1 })
      .expect(201);

    const started = await request(app)
      .post(`/api/qr/${qrToken}/checkout`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({
        splitMode: 'fixed-amount',
        allocations: [
          { customerId: host.id, assignedAmountLkr: 1500 },
          { customerId: friend.id, assignedAmountLkr: 500 },
        ],
      })
      .expect(201);

    expect(started.body.checkout.totalAmountLkr).toBe(2000);
    expect(started.body.checkout.remainingAmountLkr).toBe(2000);

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: sodaId, quantity: 1 })
      .expect(409);

    const endBlocked = await request(app)
      .post(`/api/qr/${qrToken}/end`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(409);
    expect(endBlocked.body.error).toBe('CHECKOUT_IN_PROGRESS');

    await request(app).post(`/api/qr/${qrToken}/checkout/pay`).set('Authorization', `Bearer ${host.token}`).expect(200);

    const repeated = await request(app)
      .post(`/api/qr/${qrToken}/checkout/pay`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(repeated.body.checkout.paidAmountLkr).toBe(1500);
    expect(repeated.body.checkout.remainingAmountLkr).toBe(500);

    const finalPay = await request(app)
      .post(`/api/qr/${qrToken}/checkout/pay`)
      .set('Authorization', `Bearer ${friend.token}`)
      .expect(200);

    expect(finalPay.body.checkout.status).toBe('paid');
    expect(finalPay.body.checkout.remainingAmountLkr).toBe(0);
    expect(finalPay.body.checkout.order).toMatchObject({
      round: 1,
      status: 'received',
      totalAmountLkr: 2000,
    });

    const dbOrder = await Order.findById(finalPay.body.checkout.order.id).orFail().exec();
    expect(dbOrder.orderType).toBe('dine-in');
    expect(dbOrder.items).toHaveLength(2);

    const nextRound = await request(app)
      .post(`/api/qr/${qrToken}/checkout/order-again`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(nextRound.body.currentRound).toBe(2);

    const cartAfter = await request(app)
      .get(`/api/qr/${qrToken}/cart`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(cartAfter.body.cart.status).toBe('open');
    expect(cartAfter.body.cart.currentRound).toBe(2);
    expect(cartAfter.body.cart.items).toHaveLength(0);
  });

  it('runs selective split queue with skip, restart, and host remainder payment', async () => {
    const { host, friend, qrToken } = await startSeatedGroup();

    await request(app)
      .post(`/api/qr/${qrToken}/cart/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: burgerId, quantity: 1 })
      .expect(201);

    const started = await request(app)
      .post(`/api/qr/${qrToken}/checkout`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ splitMode: 'free-queue' })
      .expect(201);

    expect(started.body.checkout.queueState.activeCustomerId).toBe(friend.id);

    const friendSkipped = await request(app)
      .post(`/api/qr/${qrToken}/checkout/queue-turn`)
      .set('Authorization', `Bearer ${friend.token}`)
      .send({ amountLkr: 0 })
      .expect(200);
    expect(friendSkipped.body.checkout.queueState.activeCustomerId).toBe(host.id);

    const hostPartial = await request(app)
      .post(`/api/qr/${qrToken}/checkout/queue-turn`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ amountLkr: 500 })
      .expect(200);
    expect(hostPartial.body.checkout.queueState.isQueueFinished).toBe(true);
    expect(hostPartial.body.checkout.remainingAmountLkr).toBe(1000);

    const restarted = await request(app)
      .post(`/api/qr/${qrToken}/checkout/queue-restart`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ hostAmountLkr: 200 })
      .expect(200);
    expect(restarted.body.checkout.remainingAmountLkr).toBe(800);
    expect(restarted.body.checkout.queueState.isQueueFinished).toBe(false);

    await request(app)
      .post(`/api/qr/${qrToken}/checkout/queue-turn`)
      .set('Authorization', `Bearer ${friend.token}`)
      .send({ amountLkr: 300 })
      .expect(200);

    await request(app)
      .post(`/api/qr/${qrToken}/checkout/queue-turn`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ amountLkr: 0 })
      .expect(200);

    const finished = await request(app)
      .post(`/api/qr/${qrToken}/checkout/pay-remainder`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(finished.body.checkout.status).toBe('paid');
    expect(finished.body.checkout.remainingAmountLkr).toBe(0);
    expect(finished.body.checkout.order.status).toBe('received');

    await request(app).post(`/api/qr/${qrToken}/end`).set('Authorization', `Bearer ${host.token}`).expect(204);
  });
});
