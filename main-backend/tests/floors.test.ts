import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  tables: [] as Array<Record<string, unknown>>,
  visits: [] as Array<Record<string, unknown>>,
  carts: [] as Array<Record<string, unknown>>,
  checkouts: [] as Array<Record<string, unknown>>,
  customers: new Map<string, Record<string, unknown>>(),
  duplicateOnCreate: false,
}));

function makeExec<T>(value: T) {
  return { exec: vi.fn().mockResolvedValue(value) };
}

function makeQuery<T>(value: T) {
  const query = {
    sort: vi.fn(() => query),
    exec: vi.fn().mockResolvedValue(value),
  };
  return query;
}

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>();
  return {
    ...actual,
    default: {
      ...actual.default,
      isObjectIdOrHexString: actual.default.isObjectIdOrHexString,
      connection: {
        transaction: vi.fn(async (fn: (session: unknown) => Promise<unknown>) => fn({})),
      },
      Types: actual.Types,
    },
  };
});

vi.mock('../src/services/auth.js', () => ({
  createAuthService: () => ({
    authenticate: vi.fn(async (token: string) => {
      if (token === 'admin-token') {
        return { id: new Types.ObjectId().toString(), role: 'admin', name: 'Admin', email: 'admin@restora.lk' };
      }
      if (token === 'customer-token') {
        return {
          id: '65f000000000000000000001',
          role: 'customer',
          name: 'Sandev',
          email: 'sandev@restora.lk',
        };
      }
      if (token === 'kitchen-token') {
        return { id: new Types.ObjectId().toString(), role: 'kitchen', name: 'Chef', email: 'chef@restora.lk' };
      }
      throw new Error('Invalid token');
    }),
  }),
  createCustomerAccount: vi.fn(),
}));

vi.mock('../src/services/settings.js', () => ({
  getRestaurantSettings: vi.fn(async () => ({
    id: 'restaurant',
    name: 'Restora',
    timezone: 'Asia/Colombo',
    currency: 'LKR',
    bookingHours: [],
    defaultVisitMinutes: 90,
    minReservationMinutes: 30,
    maxReservationMinutes: 180,
    noShowWarningMinutes: 10,
    noShowCancelMinutes: 20,
    freeSplitTurnSeconds: 30,
  })),
  updateRestaurantSettings: vi.fn(),
}));

vi.mock('../src/model/accounts.js', () => ({
  staffRoles: ['kitchen', 'admin'],
  User: {},
  RestaurantSettings: {},
  Customer: {
    findById: vi.fn((id: string) => makeExec(mockState.customers.get(id) ?? null)),
  },
}));

vi.mock('../src/model/dining.js', () => ({
  tableTypes: ['walk-in', 'reservable'],
  visitTypes: ['walk-in', 'reservation'],
  visitStatuses: ['reserved', 'seated', 'closed', 'cancelled', 'no-show'],
  DiningTable: {
    find: vi.fn(() => makeQuery(mockState.tables)),
    findById: vi.fn((id: string) =>
      makeExec(mockState.tables.find((t) => String(t._id) === String(id)) ?? null),
    ),
    findOne: vi.fn((filter: { qrCodeSlug?: string }) =>
      makeExec(
        mockState.tables.find((t) => t.qrCodeSlug === filter.qrCodeSlug) ?? null,
      ),
    ),
    create: vi.fn(async (doc: Record<string, unknown>) => {
      if (mockState.duplicateOnCreate) {
        const err = new Error('Duplicate key') as Error & { code?: number };
        err.code = 11000;
        throw err;
      }
      const created = {
        ...doc,
        _id: new Types.ObjectId(),
        save: vi.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      };
      mockState.tables.push(created);
      return created;
    }),
    updateOne: vi.fn((filter: { _id: unknown }, update: { $set?: Record<string, unknown> }) => {
      const target = mockState.tables.find((t) => String(t._id) === String(filter._id));
      if (target && update.$set) Object.assign(target, update.$set);
      return makeExec({ modifiedCount: target ? 1 : 0 });
    }),
    deleteOne: vi.fn((filter: { _id: unknown }) => {
      const idx = mockState.tables.findIndex((t) => String(t._id) === String(filter._id));
      if (idx >= 0) mockState.tables.splice(idx, 1);
      return makeExec({ deletedCount: idx >= 0 ? 1 : 0 });
    }),
    countDocuments: vi.fn(() => makeExec(mockState.tables.length)),
  },
  TableVisit: {
    find: vi.fn((filter: Record<string, unknown>) => {
      const matches = mockState.visits.filter((v) => {
        if (filter.status && v.status !== filter.status) return false;
        const tableFilter = filter.tableId as { $in?: unknown[] } | unknown;
        if (tableFilter && typeof tableFilter === 'object' && '$in' in tableFilter) {
          return (tableFilter.$in ?? []).some((id) => String(id) === String(v.tableId));
        }
        if (tableFilter) return String(v.tableId) === String(tableFilter);
        return true;
      });
      return makeQuery(matches);
    }),
    findOne: vi.fn((filter: Record<string, unknown>) => {
      const found = mockState.visits.find(
        (v) =>
          (!filter.tableId || String(v.tableId) === String(filter.tableId)) &&
          (!filter.status || v.status === filter.status),
      );
      return makeQuery(found ?? null);
    }),
    exists: vi.fn((filter: Record<string, unknown>) => {
      const found = mockState.visits.find(
        (v) =>
          (!filter.tableId || String(v.tableId) === String(filter.tableId)) &&
          (!filter.status || v.status === filter.status),
      );
      return makeExec(found ? { _id: found._id } : null);
    }),
    create: vi.fn(async (docs: Array<Record<string, unknown>>) => {
      const created = docs.map((d) => ({
        ...d,
        _id: new Types.ObjectId(),
        save: vi.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      }));
      mockState.visits.push(...created);
      return created;
    }),
    updateMany: vi.fn((filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
      for (const v of mockState.visits) {
        const idIn = (filter._id as { $in?: unknown[] } | undefined)?.$in;
        const matchesId = !idIn || idIn.some((id) => String(id) === String(v._id));
        const matchesTable = !filter.tableId || String(v.tableId) === String(filter.tableId);
        const matchesStatus = !filter.status || v.status === filter.status;
        if (matchesId && matchesTable && matchesStatus && update.$set) {
          Object.assign(v, update.$set);
        }
      }
      return makeExec({ modifiedCount: 1 });
    }),
  },
}));

vi.mock('../src/model/cart.js', () => ({
  cartStatuses: ['open', 'in-checkout', 'closed'],
  Cart: {
    find: vi.fn((filter: Record<string, unknown>) => {
      const idIn = (filter.visitId as { $in?: unknown[] } | undefined)?.$in ?? [];
      const matches = mockState.carts.filter(
        (c) => idIn.some((id) => String(id) === String(c.visitId)) && c.status !== 'closed',
      );
      return makeExec(matches);
    }),
    findOne: vi.fn((filter: Record<string, unknown>) => {
      const found = mockState.carts.find(
        (c) =>
          (!filter.visitId || String(c.visitId) === String(filter.visitId)) &&
          c.status !== 'closed',
      );
      return makeExec(found ?? null);
    }),
    create: vi.fn(async (docs: Array<Record<string, unknown>>) => {
      const created = docs.map((d) => ({
        ...d,
        _id: new Types.ObjectId(),
        save: vi.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      }));
      mockState.carts.push(...created);
      return created;
    }),
    updateMany: vi.fn((filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
      const idIn = (filter.visitId as { $in?: unknown[] } | undefined)?.$in ?? [];
      for (const c of mockState.carts) {
        if (idIn.some((id) => String(id) === String(c.visitId)) && c.status !== 'closed' && update.$set) {
          Object.assign(c, update.$set);
        }
      }
      return makeExec({ modifiedCount: 1 });
    }),
  },
}));

vi.mock('../src/model/checkout.js', () => ({
  checkoutStatuses: ['splitting', 'paying', 'paid', 'cancelled'],
  splitModes: ['percentage', 'fixed-amount', 'free-queue'],
  Checkout: {
    find: vi.fn((filter: Record<string, unknown>) => {
      const idIn = (filter._id as { $in?: unknown[] } | undefined)?.$in ?? [];
      return makeExec(mockState.checkouts.filter((c) => idIn.some((id) => String(id) === String(c._id))));
    }),
    findById: vi.fn((id: string) =>
      makeExec(mockState.checkouts.find((c) => String(c._id) === String(id)) ?? null),
    ),
    create: vi.fn(async (doc: Record<string, unknown>) => {
      const created = {
        ...doc,
        _id: new Types.ObjectId(),
        save: vi.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      };
      mockState.checkouts.push(created);
      return created;
    }),
    updateOne: vi.fn((filter: { _id: unknown }, update: { $set?: Record<string, unknown> }) => {
      const target = mockState.checkouts.find((c) => String(c._id) === String(filter._id));
      if (target && update.$set) Object.assign(target, update.$set);
      return makeExec({ modifiedCount: target ? 1 : 0 });
    }),
    updateMany: vi.fn((_filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
      for (const c of mockState.checkouts) {
        if (update.$set) Object.assign(c, update.$set);
      }
      return makeExec({ modifiedCount: 1 });
    }),
  },
}));

import { createApp } from '../src/app.js';

const testConfig = {
  production: false,
  port: 3000,
  mongoUri: 'mongodb://localhost:27017/restora-test',
  appOrigins: ['http://localhost:5173', 'http://localhost:5175'],
  jwtSecret: 'a'.repeat(64),
  trustProxy: 0,
  cookieSameSite: 'lax' as const,
};

function makeTable(overrides: Partial<Record<string, unknown>> = {}) {
  const doc: Record<string, unknown> = {
    _id: new Types.ObjectId(),
    label: 'W-01',
    hall: 'Hall A – Walk-In',
    tableType: 'walk-in',
    capacity: 4,
    qrCodeSlug: 'restora-w-01',
    activeVisitId: null,
    isActive: true,
    save: vi.fn(async function (this: Record<string, unknown>) {
      return this;
    }),
    ...overrides,
  };
  return doc;
}

describe('Live Floors & QR Table API (Backend)', () => {
  const app = createApp(testConfig);

  beforeEach(() => {
    mockState.tables = [];
    mockState.visits = [];
    mockState.carts = [];
    mockState.checkouts = [];
    mockState.customers.clear();
    mockState.duplicateOnCreate = false;

    mockState.customers.set('65f000000000000000000001', {
      _id: new Types.ObjectId('65f000000000000000000001'),
      name: 'Sandev',
      disabledAt: null,
    });
  });

  it('BE-01: enforces admin authentication and role guard on /api/admin/floors', async () => {
    const unauth = await request(app).get('/api/admin/floors');
    expect(unauth.status).toBe(401);
    expect(unauth.body.error).toBe('AUTHENTICATION_REQUIRED');

    const forbidden = await request(app)
      .get('/api/admin/floors')
      .set('Authorization', 'Bearer customer-token');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error).toBe('FORBIDDEN');
  });

  it('BE-02: lists hydrated tables with live session status and checkout details', async () => {
    const tableId = new Types.ObjectId();
    const visitId = new Types.ObjectId();
    const cartId = new Types.ObjectId();
    const checkoutId = new Types.ObjectId();

    mockState.tables.push(
      makeTable({ _id: tableId, label: 'R-01', tableType: 'reservable', hall: 'Hall B – Reservable', qrCodeSlug: 'restora-r-01', activeVisitId: visitId }),
    );
    mockState.visits.push({
      _id: visitId,
      tableId,
      hostCustomerId: null,
      hostName: 'Sandev',
      visitType: 'reservation',
      partySize: 4,
      joinPin: '4829',
      status: 'seated',
    });
    mockState.carts.push({
      _id: cartId,
      visitId,
      tableId,
      currentRound: 2,
      status: 'in-checkout',
      participants: [{ customerId: null, displayName: 'Sandev', isHost: true }],
      items: [{ _id: new Types.ObjectId(), name: 'Margherita Pizza', unitPriceLkr: 1800, quantity: 1 }],
      activeCheckoutId: checkoutId,
    });
    mockState.checkouts.push({
      _id: checkoutId,
      cartId,
      visitId,
      tableId,
      splitMode: 'percentage',
      paidAmountLkr: 600,
    });

    const res = await request(app)
      .get('/api/admin/floors')
      .set('Authorization', 'Bearer admin-token');

    expect(res.status).toBe(200);
    expect(res.body.tables).toHaveLength(1);
    expect(res.body.tables[0]).toMatchObject({
      label: 'R-01',
      status: 'in-checkout',
      session: {
        joinPin: '4829',
        hostName: 'Sandev',
        currentRound: 2,
        splitMode: 'percentage',
        paidLkr: 600,
      },
    });
  });

  it('BE-03: validates and creates a new table with normalized label and QR slug', async () => {
    const invalid = await request(app)
      .post('/api/admin/tables')
      .set('Authorization', 'Bearer admin-token')
      .send({ label: 'W-07', hallType: 'walk-in', capacity: 0, isActive: true });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe('INVALID_INPUT');

    const created = await request(app)
      .post('/api/admin/tables')
      .set('Authorization', 'Bearer admin-token')
      .send({ label: 'w-07', hallType: 'walk-in', capacity: 6, isActive: true });

    expect(created.status).toBe(201);
    expect(created.body.table).toMatchObject({
      label: 'W-07',
      hallType: 'walk-in',
      capacity: 6,
      qrCodeSlug: 'restora-w-07',
      status: 'free',
    });
  });

  it('BE-04: returns 409 TABLE_ALREADY_EXISTS on duplicate table label or slug', async () => {
    mockState.duplicateOnCreate = true;

    const res = await request(app)
      .post('/api/admin/tables')
      .set('Authorization', 'Bearer admin-token')
      .send({ label: 'W-01', hallType: 'walk-in', capacity: 4, isActive: true });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('TABLE_ALREADY_EXISTS');
  });

  it('BE-05: blocks deleting or deactivating a table with an active session, allows deleting free tables', async () => {
    const busyTable = makeTable({ label: 'W-02', qrCodeSlug: 'restora-w-02' });
    const freeTable = makeTable({ label: 'W-09', qrCodeSlug: 'restora-w-09' });
    mockState.tables.push(busyTable, freeTable);
    mockState.visits.push({
      _id: new Types.ObjectId(),
      tableId: busyTable._id,
      status: 'seated',
      joinPin: '1234',
      visitType: 'walk-in',
    });

    const patchBusy = await request(app)
      .patch(`/api/admin/tables/${String(busyTable._id)}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ isActive: false });
    expect(patchBusy.status).toBe(409);
    expect(patchBusy.body.error).toBe('ACTIVE_SESSION_EXISTS');

    const deleteBusy = await request(app)
      .delete(`/api/admin/tables/${String(busyTable._id)}`)
      .set('Authorization', 'Bearer admin-token');
    expect(deleteBusy.status).toBe(409);
    expect(deleteBusy.body.error).toBe('ACTIVE_SESSION_EXISTS');

    const deleteFree = await request(app)
      .delete(`/api/admin/tables/${String(freeTable._id)}`)
      .set('Authorization', 'Bearer admin-token');
    expect(deleteFree.status).toBe(200);
    expect(deleteFree.body.label).toBe('W-09');
  });

  it('BE-06: force-closes an active session and returns the table to free', async () => {
    const tableId = new Types.ObjectId();
    const visitId = new Types.ObjectId();
    mockState.tables.push(makeTable({ _id: tableId, label: 'R-01', activeVisitId: visitId }));
    mockState.visits.push({
      _id: visitId,
      tableId,
      status: 'seated',
      joinPin: '4829',
      visitType: 'reservation',
    });
    mockState.carts.push({
      _id: new Types.ObjectId(),
      visitId,
      tableId,
      status: 'open',
      participants: [],
      items: [],
    });

    const res = await request(app)
      .post(`/api/admin/tables/${tableId.toString()}/force-close`)
      .set('Authorization', 'Bearer admin-token');

    expect(res.status).toBe(200);
    expect(res.body.table.status).toBe('free');
    expect(res.body.table.session).toBeNull();
    expect(mockState.visits[0].status).toBe('closed');
  });

  it('BE-07: updates split mode on an active session and rejects invalid split mode values', async () => {
    const tableId = new Types.ObjectId();
    const visitId = new Types.ObjectId();
    mockState.tables.push(makeTable({ _id: tableId, label: 'W-02', activeVisitId: visitId }));
    mockState.visits.push({
      _id: visitId,
      tableId,
      status: 'seated',
      joinPin: '3194',
      visitType: 'walk-in',
    });
    mockState.carts.push({
      _id: new Types.ObjectId(),
      visitId,
      tableId,
      currentRound: 1,
      status: 'open',
      participants: [],
      items: [],
      activeCheckoutId: null,
      save: vi.fn(async function (this: Record<string, unknown>) {
        return this;
      }),
    });

    const invalid = await request(app)
      .patch(`/api/admin/tables/${tableId.toString()}/split-mode`)
      .set('Authorization', 'Bearer admin-token')
      .send({ splitMode: 'equal-split' });
    expect(invalid.status).toBe(400);

    const updated = await request(app)
      .patch(`/api/admin/tables/${tableId.toString()}/split-mode`)
      .set('Authorization', 'Bearer admin-token')
      .send({ splitMode: 'fixed-amount' });
    expect(updated.status).toBe(200);
    expect(updated.body.table.session.splitMode).toBe('fixed-amount');
  });

  it('BE-08: resolves QR table destination publicly and enforces PIN & capacity on customer start/join', async () => {
    const table = makeTable({ label: 'W-04', capacity: 4, qrCodeSlug: 'restora-w-04' });
    mockState.tables.push(table);

    const publicRes = await request(app).get('/api/tables/qr/restora-w-04');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.table.label).toBe('W-04');
    expect(publicRes.body.table.joinPin).toBeUndefined();

    const overCap = await request(app)
      .post('/api/tables/qr/restora-w-04/start')
      .set('Authorization', 'Bearer customer-token')
      .send({ partySize: 8 });
    expect(overCap.status).toBe(400);
    expect(overCap.body.error).toBe('PARTY_EXCEEDS_CAPACITY');

    const started = await request(app)
      .post('/api/tables/qr/restora-w-04/start')
      .set('Authorization', 'Bearer customer-token')
      .send({ partySize: 2 });
    expect(started.status).toBe(201);
    expect(started.body.joined).toBe(true);
    expect(started.body.session.joinPin).toMatch(/^\d{4}$/);

    const badPin = await request(app)
      .post('/api/tables/qr/restora-w-04/join')
      .set('Authorization', 'Bearer customer-token')
      .send({ joinPin: '0000' });
    expect(badPin.status).toBe(403);
    expect(badPin.body.error).toBe('INVALID_JOIN_PIN');
  });
});
