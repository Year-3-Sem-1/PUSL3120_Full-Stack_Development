import { z } from 'zod';
import { staffRoles } from '../model/accounts.js';

const validLength = (value: string) => Buffer.byteLength(value, 'utf8') <= 72;

export const emailSchema = z.string().trim().max(254).toLowerCase().pipe(z.email());
export const nameSchema = z.string().trim().min(1).max(100);
export const phoneSchema = z.string().trim().min(1).max(30).nullable().optional();
export const strongPasswordSchema = z.string().min(12).refine(validLength, 'Password must not exceed 72 UTF-8 bytes');

export const credentials = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).refine(validLength, 'Password must not exceed 72 UTF-8 bytes'),
});

export const registration = credentials.extend({
  name: nameSchema,
  phone: phoneSchema,
  password: strongPasswordSchema,
});

export const staffRegistration = registration.extend({
  role: z.enum(staffRoles),
});
