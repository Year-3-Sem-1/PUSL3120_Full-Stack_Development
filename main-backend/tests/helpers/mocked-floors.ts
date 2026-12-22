// Runs the real routes and floor services against in-memory data instead of
// MongoDB. Importing this file replaces the models with the mocks below.
import { Types } from 'mongoose';
import { createApp } from '../../src/app.js';

export const mockState = {
  tables: [] as Array<Record<string, unknown>>,
  visits: [] as Array<Record<string, unknown>>,
  carts: [] as Array<Record<string, unknown>>,
  checkouts: [] as Array<Record<string, unknown>>,
  customers: new Map<string, Record<string, unknown>>(),
  duplicateOnCreate: false,
};

function makeExec<T>(value: T) {
  return { exec: jest.fn(async () => value) };
}

function makeQuery<T>(value: T) {
  const query = {
    sort: jest.fn(() => query),
    exec: jest.fn(async () => value),
  };
  return query;
}

// The real mongoose, except that a transaction just runs its callback.
jest.mock('mongoose', () => {
  const actual = jest.requireActual<typeof import('mongoose')>('mongoose');
  const connection = {
    transaction: jest.fn(async (fn: (session: unknown) => Promise<unknown>) => fn({})),
  };
  const mocked = Object.create(actual, { connection: { value: connection } });
  return { __esModule: true, ...actual, connection, default: mocked };
});

jest.mock('../../src/services/auth.js', () => ({
  createAuthService: () => ({
    authenticate: jest.fn(async (token: string) => {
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
  createCustomerAccount: jest.fn(),
}));

jest.mock('../../src/services/settings.js', () => ({
  getRestaurantSettings: jest.fn(async () => ({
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
  updateRestaurantSettings: jest.fn(),
}));

jest.mock('../../src/model/accounts.js', () => ({
  staffRoles: ['kitchen', 'admin'],
  User: {},
  RestaurantSettings: {},
  Customer: {
    findById: jest.fn((id: string) => makeExec(mockState.customers.get(id) ?? null)),
  },
}));

jest.mock('../../src/model/dining.js', () => ({
  tableTypes: ['walk-in', 'reservable'],
  visitTypes: ['walk-in', 'reservation'],
  visitStatuses: ['reserved', 'seated', 'closed', 'cancelled', 'no-show'],
  DiningTable: {
    find: jest.fn(() => makeQuery(mockState.tables)),
    findById: jest.fn((id: string) => makeExec(mockState.tables.find((t) => String(t._id) === String(id)) ?? null)),
    findOne: jest.fn((filter: { qrCodeSlug?: string }) =>
      makeExec(mockState.tables.find((t) => t.qrCodeSlug === filter.qrCodeSlug) ?? null),
    ),
    create: jest.fn(async (doc: Record<string, unknown>) => {
      if (mockState.duplicateOnCreate) {
        const err = new Error('Duplicate key') as Error & { code?: number };
        err.code = 11000;
        throw err;
      }
      const created = {
        ...doc,
        _id: new Types.ObjectId(),
        save: jest.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      };
      mockState.tables.push(created);
      return created;
    }),
    updateOne: jest.fn((filter: { _id: unknown }, update: { $set?: Record<string, unknown> }) => {
      const target = mockState.tables.find((t) => String(t._id) === String(filter._id));
      if (target && update.$set) Object.assign(target, update.$set);
      return makeExec({ modifiedCount: target ? 1 : 0 });
    }),
    deleteOne: jest.fn((filter: { _id: unknown }) => {
      const idx = mockState.tables.findIndex((t) => String(t._id) === String(filter._id));
      if (idx >= 0) mockState.tables.splice(idx, 1);
      return makeExec({ deletedCount: idx >= 0 ? 1 : 0 });
    }),
    countDocuments: jest.fn(() => makeExec(mockState.tables.length)),
  },
  TableVisit: {
    find: jest.fn((filter: Record<string, unknown>) => {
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
    findOne: jest.fn((filter: Record<string, unknown>) => {
      const found = mockState.visits.find(
        (v) =>
          (!filter.tableId || String(v.tableId) === String(filter.tableId)) &&
          (!filter.status || v.status === filter.status),
      );
      return makeQuery(found ?? null);
    }),
    exists: jest.fn((filter: Record<string, unknown>) => {
      const found = mockState.visits.find(
        (v) =>
          (!filter.tableId || String(v.tableId) === String(filter.tableId)) &&
          (!filter.status || v.status === filter.status),
      );
      return makeExec(found ? { _id: found._id } : null);
    }),
    create: jest.fn(async (docs: Array<Record<string, unknown>>) => {
      const created = docs.map((d) => ({
        ...d,
        _id: new Types.ObjectId(),
        save: jest.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      }));
      mockState.visits.push(...created);
      return created;
    }),
    updateMany: jest.fn((filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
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

jest.mock('../../src/model/cart.js', () => ({
  cartStatuses: ['open', 'in-checkout', 'closed'],
  Cart: {
    find: jest.fn((filter: Record<string, unknown>) => {
      const idIn = (filter.visitId as { $in?: unknown[] } | undefined)?.$in ?? [];
      const matches = mockState.carts.filter(
        (c) => idIn.some((id) => String(id) === String(c.visitId)) && c.status !== 'closed',
      );
      return makeExec(matches);
    }),
    findOne: jest.fn((filter: Record<string, unknown>) => {
      const found = mockState.carts.find(
        (c) => (!filter.visitId || String(c.visitId) === String(filter.visitId)) && c.status !== 'closed',
      );
      return makeExec(found ?? null);
    }),
    create: jest.fn(async (docs: Array<Record<string, unknown>>) => {
      const created = docs.map((d) => ({
        ...d,
        _id: new Types.ObjectId(),
        save: jest.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      }));
      mockState.carts.push(...created);
      return created;
    }),
    updateMany: jest.fn((filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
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

jest.mock('../../src/model/checkout.js', () => ({
  checkoutStatuses: ['splitting', 'paying', 'paid', 'cancelled'],
  splitModes: ['percentage', 'fixed-amount', 'free-queue'],
  Checkout: {
    find: jest.fn((filter: Record<string, unknown>) => {
      const idIn = (filter._id as { $in?: unknown[] } | undefined)?.$in ?? [];
      return makeExec(mockState.checkouts.filter((c) => idIn.some((id) => String(id) === String(c._id))));
    }),
    findById: jest.fn((id: string) => makeExec(mockState.checkouts.find((c) => String(c._id) === String(id)) ?? null)),
    create: jest.fn(async (doc: Record<string, unknown>) => {
      const created = {
        ...doc,
        _id: new Types.ObjectId(),
        save: jest.fn(async function (this: Record<string, unknown>) {
          return this;
        }),
      };
      mockState.checkouts.push(created);
      return created;
    }),
    updateOne: jest.fn((filter: { _id: unknown }, update: { $set?: Record<string, unknown> }) => {
      const target = mockState.checkouts.find((c) => String(c._id) === String(filter._id));
      if (target && update.$set) Object.assign(target, update.$set);
      return makeExec({ modifiedCount: target ? 1 : 0 });
    }),
    updateMany: jest.fn((_filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
      for (const c of mockState.checkouts) {
        if (update.$set) Object.assign(c, update.$set);
      }
      return makeExec({ modifiedCount: 1 });
    }),
  },
}));

const testConfig = {
  production: false,
  port: 3000,
  mongoUri: 'mongodb://localhost:27017/restora-test',
  appOrigins: ['http://localhost:5173', 'http://localhost:5175'],
  jwtSecret: 'a'.repeat(64),
  trustProxy: 0,
  cookieSameSite: 'lax' as const,
};

export const app = createApp(testConfig, {
  sendMailRequired: jest.fn(async () => 'test-mail'),
  sendMailBackground: jest.fn(),
});

export function makeTable(overrides: Partial<Record<string, unknown>> = {}) {
  const doc: Record<string, unknown> = {
    _id: new Types.ObjectId(),
    label: 'W-01',
    hall: 'Hall A – Walk-In',
    tableType: 'walk-in',
    capacity: 4,
    qrCodeSlug: 'restora-w-01',
    activeVisitId: null,
    isActive: true,
    save: jest.fn(async function (this: Record<string, unknown>) {
      return this;
    }),
    ...overrides,
  };
  return doc;
}

/** Empties the in-memory data before each test in the calling file. */
export function resetFloorsBeforeEach() {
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
}
