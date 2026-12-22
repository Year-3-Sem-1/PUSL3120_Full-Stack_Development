import request from 'supertest';
import { app, makeTable, mockState, resetFloorsBeforeEach } from '../../helpers/mocked-floors.js';

describe('Live Floors & QR Table API (Backend)', () => {
  resetFloorsBeforeEach();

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
