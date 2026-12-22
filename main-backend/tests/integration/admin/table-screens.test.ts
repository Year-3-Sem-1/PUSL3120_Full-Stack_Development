import request from 'supertest';
import { Customer, DiningTable, RefreshToken, User } from '../../../src/model/index.js';
import { staffToken } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable, deviceMe, pair } from '../../helpers/tables.js';

setUpTestApp('screens', [User, Customer, RefreshToken, DiningTable]);

describe('admin unpairing', () => {
  it('lets an admin unpair a device, after which its token is rejected', async () => {
    const table = await createTable();
    const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);
    const adminToken = await staffToken('admin');

    const floor = await request(app).get('/api/admin/floors').set('Authorization', `Bearer ${adminToken}`).expect(200);
    const listed = JSON.stringify(floor.body);
    expect(listed).toContain('lastSeenAt');

    const response = await request(app)
      .delete(`/api/admin/tables/${table.id}/device`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(response.body.table.displayDevice).toBeNull();
    await deviceMe(body.deviceToken).expect(401);
  });

  it('is admin-only', async () => {
    const table = await createTable();
    await request(app)
      .delete(`/api/admin/tables/${table.id}/device`)
      .set('Authorization', `Bearer ${await staffToken('kitchen')}`)
      .expect(403);
  });
});
