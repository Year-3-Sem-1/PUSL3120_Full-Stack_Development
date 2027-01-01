import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid identifier');

export const addCartItemSchema = z.strictObject({
  menuItemId: objectIdSchema,
  quantity: z.number().int().min(1).max(50).default(1),
});

export const updateCartItemSchema = z.strictObject({
  quantity: z.number().int().min(0).max(50),
});
