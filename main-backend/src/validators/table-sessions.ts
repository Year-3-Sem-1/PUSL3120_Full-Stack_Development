import { z } from 'zod';
import { credentials } from './auth.js';

export const checkInSchema = credentials.pick({ password: true });

export const startDineInSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter the 4-digit code'),
  partySize: z.number().int().min(1).max(30),
});
