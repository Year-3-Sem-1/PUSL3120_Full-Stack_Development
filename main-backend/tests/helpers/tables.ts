import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DiningTable } from '../../src/model/index.js';
import { app } from './app.js';

let tableCounter = 0;
export async function createTable(overrides: Record<string, unknown> = {}) {
  tableCounter += 1;
  return DiningTable.create({
    label: `T-${tableCounter}`,
    hall: 'Main hall',
    tableType: 'walk-in',
    capacity: 4,
    qrCodeSlug: `t-${tableCounter}-${randomUUID().slice(0, 8)}`,
    ...overrides,
  });
}

export const pair = (accessToken: string, body: Record<string, unknown>) =>
  request(app).post('/api/table-display/pair').set('Authorization', `Bearer ${accessToken}`).send(body);

export const deviceMe = (deviceToken: string) =>
  request(app).get('/api/table-display/me').set('Authorization', `Device ${deviceToken}`);
