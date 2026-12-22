import request from 'supertest';
import { RestaurantSettings, User } from '../../../src/model/index.js';
import { staffToken } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';

setUpTestApp('pub_settings', [RestaurantSettings, User]);

describe('Public restaurant settings API (/api/settings)', () => {
  it('returns default public restaurant info without authentication', async () => {
    const response = await request(app).get('/api/settings').expect(200);

    expect(response.body).toEqual({
      name: 'Restora',
      timezone: 'Asia/Colombo',
      bookingHours: [],
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('does not expose internal or admin-only setting fields', async () => {
    const response = await request(app).get('/api/settings').expect(200);

    expect(Object.keys(response.body).sort()).toEqual(['bookingHours', 'name', 'timezone']);
    expect(response.body.freeSplitTurnSeconds).toBeUndefined();
    expect(response.body.noShowWarningMinutes).toBeUndefined();
    expect(response.body.noShowCancelMinutes).toBeUndefined();
    expect(response.body.defaultVisitMinutes).toBeUndefined();
    expect(response.body.id).toBeUndefined();
  });

  it('reflects opening hours updated through admin settings', async () => {
    const adminToken = await staffToken('admin');
    const updatedHours = [
      { weekday: 1, startMinute: 660, endMinute: 1320 },
      { weekday: 5, startMinute: 660, endMinute: 1380 },
      { weekday: 6, startMinute: 600, endMinute: 900 },
      { weekday: 6, startMinute: 1080, endMinute: 1380 },
    ];

    await request(app)
      .patch('/api/admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Restora Colombo',
        timezone: 'Asia/Colombo',
        bookingHours: updatedHours,
      })
      .expect(200);

    const publicResponse = await request(app).get('/api/settings').expect(200);

    expect(publicResponse.body).toEqual({
      name: 'Restora Colombo',
      timezone: 'Asia/Colombo',
      bookingHours: updatedHours,
    });
  });

  it('keeps settings mutations protected from unauthenticated callers', async () => {
    await request(app)
      .patch('/api/admin/settings')
      .send({ bookingHours: [{ weekday: 1, startMinute: 600, endMinute: 1200 }] })
      .expect(401);
  });
});
