import { z } from 'zod';
import { credentials } from './auth.js';

export const checkInSchema = credentials.pick({ password: true });

const fourDigits = (message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{4}$/, message);

export const startDineInSchema = z.strictObject({
  code: fourDigits('Enter the 4-digit code'),
  partySize: z.number().int().min(1).max(30),
});

export const joinSessionSchema = z.strictObject({ pin: fourDigits('Enter the 4-digit PIN') });
