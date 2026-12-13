import { z } from 'zod';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const imageUrlSchema = z
  .union([z.string().trim().max(512), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    return value;
  })
  .refine((value) => {
    if (value === undefined || value === null) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Image URL must start with http:// or https://');

const dietaryTagsSchema = z
  .array(z.string().trim().min(1).max(30))
  .max(10)
  .transform((tags) => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(tag);
      }
    }
    return result;
  });

export const createMenuCategorySchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().toLowerCase().min(1).max(80).regex(slugPattern).optional(),
  isActive: z.boolean().optional(),
});

export const updateMenuCategorySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(80).optional(),
    slug: z.string().trim().toLowerCase().min(1).max(80).regex(slugPattern).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.slug !== undefined || data.isActive !== undefined,
    { message: 'At least one field must be provided' },
  );

export const reorderMenuCategoriesSchema = z.strictObject({
  categoryIds: z.array(z.string().trim().min(1)).min(1).max(200),
});

export const listMenuItemsQuerySchema = z.object({
  categoryId: z.string().trim().min(1).optional(),
  stock: z.enum(['all', 'in_stock', 'sold_out']).default('all'),
  search: z.string().trim().max(100).optional(),
});

export const createMenuItemSchema = z.strictObject({
  categoryId: z.string().trim().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  priceLkr: z.number().finite().min(0).max(1_000_000),
  imageUrl: imageUrlSchema,
  dietaryTags: dietaryTagsSchema.optional(),
  isAvailable: z.boolean().optional(),
});

export const updateMenuItemSchema = z
  .strictObject({
    categoryId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    priceLkr: z.number().finite().min(0).max(1_000_000).optional(),
    imageUrl: imageUrlSchema,
    dietaryTags: dietaryTagsSchema.optional(),
    isAvailable: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.categoryId !== undefined ||
      data.name !== undefined ||
      data.description !== undefined ||
      data.priceLkr !== undefined ||
      data.imageUrl !== undefined ||
      data.dietaryTags !== undefined ||
      data.isAvailable !== undefined,
    { message: 'At least one field must be provided' },
  );

export type CreateMenuCategoryInput = z.infer<typeof createMenuCategorySchema>;
export type UpdateMenuCategoryInput = z.infer<typeof updateMenuCategorySchema>;
export type ReorderMenuCategoriesInput = z.infer<typeof reorderMenuCategoriesSchema>;
export type ListMenuItemsQuery = z.infer<typeof listMenuItemsQuerySchema>;
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;
