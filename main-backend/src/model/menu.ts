import { model, Schema } from 'mongoose';
import { embedded, integer, options, ref, text, weeklyWindow } from './fields.js';

const categorySchema = new Schema({
  name: text(80),
  slug: { ...text(80), lowercase: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  displayOrder: { ...integer(0), default: 0 },
  archivedAt: Date,
}, options);
categorySchema.index({ slug: 1 }, { unique: true });

const dishImage = new Schema({
  container: { ...text(63), match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  blobName: text(1024),
  altText: text(160),
}, embedded);

const itemSchema = new Schema({
  categoryId: ref('MenuCategory'),
  name: text(120),
  description: { type: String, trim: true, maxlength: 1000 },
  priceMinor: integer(1, 100_000_000),
  dietaryTags: [{ ...text(40), lowercase: true }],
  images: { type: [dishImage], validate: (images: unknown[]) => images.length <= 5 },
  serviceWindows: [weeklyWindow],
  soldOut: { type: Boolean, default: false, required: true },
  archivedAt: Date,
  confirmationRevision: { ...integer(0), default: 0, select: false },
}, options);
itemSchema.index({ categoryId: 1, archivedAt: 1, name: 1 });

export const MenuCategory = model('MenuCategory', categorySchema);
export const MenuItem = model('MenuItem', itemSchema);
