import { z } from 'zod';
import { splitModes } from '../model/checkout.js';
import { tableTypes } from '../model/dining.js';

export const createTableSchema = z.strictObject({
  label: z.string().trim().min(2).max(30),
  hallType: z.enum(tableTypes),
  capacity: z.number().int().min(1).max(30),
  isActive: z.boolean().default(true),
});

export const updateTableSchema = z
  .strictObject({
    label: z.string().trim().min(2).max(30).optional(),
    hallType: z.enum(tableTypes).optional(),
    capacity: z.number().int().min(1).max(30).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.label !== undefined ||
      data.hallType !== undefined ||
      data.capacity !== undefined ||
      data.isActive !== undefined,
    { message: 'At least one field must be provided' },
  );

export const walkInSessionSchema = z.strictObject({
  hostName: z.string().trim().min(2).max(100),
  partySize: z.number().int().min(1).max(30),
});

export const updateSplitModeSchema = z.strictObject({
  splitMode: z.enum(splitModes),
});
