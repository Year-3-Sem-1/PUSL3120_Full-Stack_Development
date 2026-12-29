import { Types } from 'mongoose';
import request from 'supertest';
import { app, makeTable, mockState, resetFloorsBeforeEach } from '../../helpers/mocked-floors.js';

describe('Live Floors & QR Table API (Backend)', () => {
  resetFloorsBeforeEach();

  it('BE-01: enforces admin authentication and role guard on /api/admin/floors', async () => {
    const unauth = await request(app).get('/api/admin/floors');
    expect(unauth.status).toBe(401);
    expect(unauth.body.error).toBe('AUTHENTICATION_REQUIRED');

    const forbidden = await request(app).get('/api/admin/floors').set('Authorization', 'Bearer customer-token');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error).toBe('FORBIDDEN');
  });

  it('BE-02: lists hydrated tables with live session status and checkout details', async () => {
    const tableId = new Types.ObjectId();
    const visitId = new Types.ObjectId();
    const cartId = new Types.ObjectId();
    const checkoutId = new Types.ObjectId();

    mockState.tables.push(
      makeTable({
        _id: tableId,
        label: 'R-01',
        tableType: 'reservable',
        hall: 'Hall B – Reservable',
        qrCodeSlug: 'restora-r-01',
        activeVisitId: visitId,
      }),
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

    const res = await request(app).get('/api/admin/floors').set('Authorization', 'Bearer admin-token');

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

  it('BE-06: force-closes an active session and starts cleaning the table', async () => {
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
    expect(res.body.table.status).toBe('cleaning');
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
      save: jest.fn(async function (this: Record<string, unknown>) {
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
});
