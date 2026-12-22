import { z } from 'zod';

export const pairDeviceSchema = z.strictObject({
  tableId: z.string().trim().min(1).max(64),
  // The token this tablet held before, if any, so its old table is released.
  previousDeviceToken: z.string().trim().max(128).optional(),
});
