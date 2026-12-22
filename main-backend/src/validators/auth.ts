import { z } from 'zod';
import { staffRoles } from '../model/accounts.js';

const validLength = (value: string) => Buffer.byteLength(value, 'utf8') <= 72;
const strongCharacters = (value: string) => /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);

export const emailSchema = z.string().trim().max(254).toLowerCase().pipe(z.email());
export const nameSchema = z.string().trim().min(1).max(100);
export const phoneSchema = z.string().trim().min(1).max(30).nullable().optional();
export const strongPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .refine(validLength, 'Password must not exceed 72 UTF-8 bytes')
  .refine(strongCharacters, 'Password must include upper and lower case letters and a number');

export const credentials = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).refine(validLength, 'Password must not exceed 72 UTF-8 bytes'),
});

export const emailVerification = z.strictObject({
  email: emailSchema,
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const resendVerification = z.strictObject({
  email: emailSchema,
});

export const registration = credentials.extend({
  name: nameSchema,
  phone: phoneSchema,
  password: strongPasswordSchema,
});

export const staffRegistration = registration.extend({
  role: z.enum(staffRoles),
});
