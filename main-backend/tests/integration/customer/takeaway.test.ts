import request from 'supertest';
import {
  Cart,
  Checkout,
  Customer,
  MenuCategory,
  MenuItem,
  Order,
  RefreshToken,
  RestaurantSettings,
  User,
} from '../../../src/model/index.js';
import { customerToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';

setUpTestApp('takeaway', [
  User,
  Customer,
  RefreshToken,
  Cart,
  Checkout,
  Order,
  MenuCategory,
  MenuItem,
  RestaurantSettings,
]);

let pastaId: string;
let teaId: string;

async function signIn(name: string) {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOneAndUpdate({ email }, { $set: { name } }, { returnDocument: 'after' })
    .orFail()
    .exec();
  return { id: customer.id as string, name: customer.name, token };
}

beforeAll(async () => {
  const category = await MenuCategory.create({ name: 'Takeaway Mains', slug: 'takeaway-mains', isActive: true });
  const pasta = await MenuItem.create({
    categoryId: category._id,
    name: 'Truffle Pasta',
    priceLkr: 1800,
    isAvailable: true,
  });
  const tea = await MenuItem.create({
    categoryId: category._id,
    name: 'Iced Tea',
    priceLkr: 600,
    isAvailable: true,
  });
  pastaId = pasta.id;
  teaId = tea.id;
});

describe('takeaway ordering flow', () => {
  it('supports shareable link join, group bag edits, host-only pay, pickup receipt, and history removal', async () => {
    const host = await signIn('Sandev');
    const friend = await signIn('Dineth');

    const created = await request(app).post('/api/takeaway').set('Authorization', `Bearer ${host.token}`).expect(201);
    const code = created.body.session.code as string;

    const preview = await request(app).get(`/api/takeaway/${code}`).expect(200);
    expect(preview.body.takeaway.hostName).toBe('Sandev');
    expect(preview.body.takeaway.status).toBe('open');

    const joined = await request(app)
      .get(`/api/takeaway/${code}/session`)
      .set('Authorization', `Bearer ${friend.token}`)
      .expect(200);
    expect(joined.body.session.isHost).toBe(false);
    expect(joined.body.session.cart.participants).toHaveLength(2);

    await request(app)
      .post(`/api/takeaway/${code}/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: pastaId, quantity: 1 })
      .expect(201);

    const friendAdded = await request(app)
      .post(`/api/takeaway/${code}/items`)
      .set('Authorization', `Bearer ${friend.token}`)
      .send({ menuItemId: teaId, quantity: 2 })
      .expect(201);
    expect(friendAdded.body.cart.totalAmountLkr).toBe(3000);

    await request(app).post(`/api/takeaway/${code}/pay`).set('Authorization', `Bearer ${friend.token}`).expect(403);

    const paid = await request(app)
      .post(`/api/takeaway/${code}/pay`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);

    expect(paid.body.receipt.pickupCode).toMatch(/^TK-\d{4}$/);
    expect(paid.body.receipt.totalAmountLkr).toBe(3000);
    expect(paid.body.receipt.status).toBe('received');

    const repeatedPay = await request(app)
      .post(`/api/takeaway/${code}/pay`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(repeatedPay.body.receipt.id).toBe(paid.body.receipt.id);

    const mine = await request(app).get('/api/takeaway/mine').set('Authorization', `Bearer ${host.token}`).expect(200);
    expect(mine.body.activeSessions).toHaveLength(0);
    expect(mine.body.orders).toHaveLength(1);
    expect(mine.body.orders[0].pickupCode).toBe(paid.body.receipt.pickupCode);

    await request(app)
      .delete(`/api/takeaway/orders/${paid.body.receipt.id}`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(204);

    const mineAfter = await request(app)
      .get('/api/takeaway/mine')
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(mineAfter.body.orders).toHaveLength(0);

    const kitchenOrder = await Order.findById(paid.body.receipt.id).exec();
    expect(kitchenOrder).not.toBeNull();
    expect(kitchenOrder?.orderType).toBe('takeaway');
  });

  it('replaces previous open takeaway when host starts a new one and allows deleting pending session', async () => {
    const host = await signIn('Sandev');

    const first = await request(app).post('/api/takeaway').set('Authorization', `Bearer ${host.token}`).expect(201);
    const second = await request(app).post('/api/takeaway').set('Authorization', `Bearer ${host.token}`).expect(201);

    await request(app).get(`/api/takeaway/${first.body.session.code}`).expect(404);

    await request(app)
      .delete(`/api/takeaway/${second.body.session.code}`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(204);

    await request(app).get(`/api/takeaway/${second.body.session.code}`).expect(404);
  });

  it('locks takeaway cart during payment and never undercharges on concurrent add + pay', async () => {
    const host = await signIn('Sandev');
    const friend = await signIn('Dineth');

    const created = await request(app).post('/api/takeaway').set('Authorization', `Bearer ${host.token}`).expect(201);
    const code = created.body.session.code as string;

    await request(app).get(`/api/takeaway/${code}/session`).set('Authorization', `Bearer ${friend.token}`).expect(200);

    await request(app)
      .post(`/api/takeaway/${code}/items`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ menuItemId: teaId, quantity: 1 })
      .expect(201);

    const locked = await request(app)
      .post(`/api/takeaway/${code}/lock`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(locked.body.cart.status).toBe('in-checkout');

    const blockedAdd = await request(app)
      .post(`/api/takeaway/${code}/items`)
      .set('Authorization', `Bearer ${friend.token}`)
      .send({ menuItemId: pastaId, quantity: 1 })
      .expect(409);
    expect(blockedAdd.body.error).toBe('CART_IN_CHECKOUT');

    const unlocked = await request(app)
      .delete(`/api/takeaway/${code}/lock`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    expect(unlocked.body.cart.status).toBe('open');

    const [friendAdd, hostPay] = await Promise.all([
      request(app)
        .post(`/api/takeaway/${code}/items`)
        .set('Authorization', `Bearer ${friend.token}`)
        .send({ menuItemId: pastaId, quantity: 1 }),
      request(app).post(`/api/takeaway/${code}/pay`).set('Authorization', `Bearer ${host.token}`),
    ]);

    expect(hostPay.status).toBe(200);
    const paidItemsSum = (hostPay.body.receipt.items as Array<{ lineTotalLkr: number }>).reduce(
      (sum, item) => sum + item.lineTotalLkr,
      0,
    );
    expect(hostPay.body.receipt.totalAmountLkr).toBe(paidItemsSum);

    if (friendAdd.status === 201) {
      expect(hostPay.body.receipt.totalAmountLkr).toBe(2400);
    } else {
      expect(friendAdd.status).toBe(409);
      expect(hostPay.body.receipt.totalAmountLkr).toBe(600);
    }
  });
});
