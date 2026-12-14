import { z } from 'zod';
import { staffRoles } from '../model/accounts.js';
import { emailSchema, nameSchema, phoneSchema, strongPasswordSchema } from './auth.js';

const paginationQuery = {
  status: z.enum(['active', 'disabled', 'all']).default('all'),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const listStaffQuerySchema = z.object({
  ...paginationQuery,
  role: z.enum(staffRoles).optional(),
});

export const listCustomersQuerySchema = z.object(paginationQuery);

export const updateStaffSchema = z
  .strictObject({
    name: nameSchema.optional(),
    email: emailSchema.optional(),
    phone: phoneSchema,
    role: z.enum(staffRoles).optional(),
    password: strongPasswordSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.phone !== undefined ||
      data.role !== undefined ||
      data.password !== undefined,
    { message: 'At least one field must be provided' },
  );

export const updateCustomerSchema = z
  .strictObject({
    name: nameSchema.optional(),
    email: emailSchema.optional(),
    phone: phoneSchema,
    noShowCount: z.number().int().min(0).max(999).optional(),
    password: strongPasswordSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.phone !== undefined ||
      data.noShowCount !== undefined ||
      data.password !== undefined,
    { message: 'At least one field must be provided' },
  );
