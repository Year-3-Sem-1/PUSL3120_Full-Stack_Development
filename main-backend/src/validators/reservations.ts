import { z } from 'zod';

const quarterHourMs = 15 * 60_000;

const startsAt = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .refine((date) => date.getTime() % quarterHourMs === 0, 'Bookings start on the quarter hour');

export const freeTablesSchema = z.strictObject({
  startsAt,
  partySize: z.coerce.number().int().min(1).max(30),
});

export const startReservationSchema = z.strictObject({
  tableId: z.string().trim().min(1).max(64),
  partySize: z.number().int().min(1).max(30),
  startsAt,
});

export const confirmReservationSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
});
