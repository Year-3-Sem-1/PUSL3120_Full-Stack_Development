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

export const customerStartSessionSchema = z.strictObject({
  partySize: z.number().int().min(1).max(30).default(2),
});

export const customerJoinSessionSchema = z.strictObject({
  joinPin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter a 4-digit join PIN'),
});

export const customerAddItemSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  unitPriceLkr: z.number().min(0).max(500_000),
  quantity: z.number().int().min(1).max(50),
});

export const customerCheckoutSchema = z.strictObject({
  splitMode: z.enum(splitModes),
});

export const customerPaySchema = z.strictObject({
  amountLkr: z.number().min(1).max(5_000_000),
});
