import type { Request, RequestHandler } from 'express';
import { type DeviceTable, findTableByDeviceToken } from '../services/table-display.js';
import { HttpError } from '../utils/http-error.js';

declare module 'express-serve-static-core' {
  interface Request {
    deviceTable?: DeviceTable;
    devicePairedAt?: Date;
  }
}

// Table display devices authenticate with `Authorization: Device <token>`. The
// token identifies a table screen, not a person, so it is kept apart from the
// staff and customer Bearer tokens and is never accepted by their routes.
export const requireDevice: RequestHandler = async (request, _response, next) => {
  const match = /^Device (\S+)$/i.exec(request.get('authorization') ?? '');
  const found = match ? await findTableByDeviceToken(match[1]) : null;
  if (!found) throw new HttpError(401, 'DEVICE_NOT_PAIRED');
  request.deviceTable = found.table;
  request.devicePairedAt = found.pairedAt;
  next();
};

export function currentDeviceTable(request: Request): DeviceTable {
  if (!request.deviceTable) throw new HttpError(401, 'DEVICE_NOT_PAIRED');
  return request.deviceTable;
}
