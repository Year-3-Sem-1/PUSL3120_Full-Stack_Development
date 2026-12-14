import { z } from 'zod';

const weeklyWindowSchema = z
  .strictObject({
    weekday: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((window) => window.endMinute > window.startMinute, {
    message: 'End minute must be greater than start minute',
    path: ['endMinute'],
  });

const validTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (tz) => {
      try {
        Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Invalid timezone' },
  );

export const updateSettingsSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    timezone: validTimezoneSchema.optional(),
    currency: z.literal('LKR').optional(),
    bookingHours: z.array(weeklyWindowSchema).max(21).optional(),
    defaultVisitMinutes: z.number().int().min(15).max(480).optional(),
    minReservationMinutes: z.number().int().min(15).max(480).optional(),
    maxReservationMinutes: z.number().int().min(15).max(480).optional(),
    noShowWarningMinutes: z.number().int().min(1).max(120).optional(),
    noShowCancelMinutes: z.number().int().min(2).max(180).optional(),
    freeSplitTurnSeconds: z.number().int().min(10).max(300).optional(),
  })
  .refine(
    (data) =>
      data.minReservationMinutes === undefined ||
      data.maxReservationMinutes === undefined ||
      data.maxReservationMinutes >= data.minReservationMinutes,
    {
      message: 'Maximum reservation minutes must be at least minimum reservation minutes',
      path: ['maxReservationMinutes'],
    },
  )
  .refine(
    (data) =>
      data.noShowWarningMinutes === undefined ||
      data.noShowCancelMinutes === undefined ||
      data.noShowCancelMinutes > data.noShowWarningMinutes,
    {
      message: 'No-show cancel minutes must be greater than warning minutes',
      path: ['noShowCancelMinutes'],
    },
  );

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
