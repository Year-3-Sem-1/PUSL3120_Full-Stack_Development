import { model, Schema, type InferSchemaType } from 'mongoose';
import { options, ref, text } from './fields.js';

const menuCategorySchema = new Schema(
  {
    name: text(80),
    slug: { ...text(80), lowercase: true },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  options,
);

menuCategorySchema.index({ slug: 1 }, { unique: true });
menuCategorySchema.index({ displayOrder: 1 });

const menuItemSchema = new Schema(
  {
    categoryId: ref('MenuCategory'),
    name: text(120),
    description: { type: String, trim: true, maxlength: 500, default: '' },
    priceLkr: { type: Number, min: 0, required: true },
    imageUrl: { type: String, trim: true, maxlength: 512, default: null },
    dietaryTags: { type: [String], default: [] },
    isAvailable: { type: Boolean, default: true },
  },
  options,
);

menuItemSchema.index({ categoryId: 1, isAvailable: 1 });

export type MenuCategoryData = InferSchemaType<typeof menuCategorySchema>;
export const MenuCategory = model('MenuCategory', menuCategorySchema);

export type MenuItemData = InferSchemaType<typeof menuItemSchema>;
export const MenuItem = model('MenuItem', menuItemSchema);
