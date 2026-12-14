import mongoose, { Types } from 'mongoose';
import { MenuCategory, MenuItem, type MenuCategoryData, type MenuItemData } from '../model/menu.js';
import { HttpError, isDuplicateKey } from '../utils/http-error.js';
import type {
  CreateMenuCategoryInput,
  CreateMenuItemInput,
  ListMenuItemsQuery,
  UpdateMenuCategoryInput,
  UpdateMenuItemInput,
} from '../validators/menu.js';

type CategoryRecord = Pick<
  MenuCategoryData,
  'name' | 'slug' | 'displayOrder' | 'isActive' | 'createdAt' | 'updatedAt'
> & {
  _id: { toString(): string };
};

type MenuItemRecord = Pick<
  MenuItemData,
  | 'categoryId'
  | 'name'
  | 'description'
  | 'priceLkr'
  | 'imageUrl'
  | 'dietaryTags'
  | 'isAvailable'
  | 'createdAt'
  | 'updatedAt'
> & {
  _id: { toString(): string };
};

function assertObjectId(id: string) {
  if (!mongoose.isObjectIdOrHexString(id)) throw new HttpError(400, 'INVALID_ID');
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || `category-${Date.now()}`;
}

function formatCategory(category: CategoryRecord, itemCount = 0, inStockCount = 0) {
  return {
    id: category._id.toString(),
    name: category.name,
    slug: category.slug,
    displayOrder: category.displayOrder,
    isActive: category.isActive,
    itemCount,
    inStockCount,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

function formatMenuItem(item: MenuItemRecord) {
  return {
    id: item._id.toString(),
    categoryId: item.categoryId.toString(),
    name: item.name,
    description: item.description ?? '',
    priceLkr: item.priceLkr,
    imageUrl: item.imageUrl ?? null,
    dietaryTags: item.dietaryTags ?? [],
    isAvailable: item.isAvailable,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function listMenuCategories() {
  const [categories, counts] = await Promise.all([
    MenuCategory.find().sort({ displayOrder: 1, createdAt: 1 }).exec(),
    MenuItem.aggregate<{ _id: Types.ObjectId; itemCount: number; inStockCount: number }>([
      {
        $group: {
          _id: '$categoryId',
          itemCount: { $sum: 1 },
          inStockCount: { $sum: { $cond: ['$isAvailable', 1, 0] } },
        },
      },
    ]).exec(),
  ]);

  const countMap = new Map<string, { itemCount: number; inStockCount: number }>();
  for (const row of counts) {
    countMap.set(row._id.toString(), {
      itemCount: row.itemCount,
      inStockCount: row.inStockCount,
    });
  }

  return categories.map((category) => {
    const stats = countMap.get(category._id.toString());
    return formatCategory(category, stats?.itemCount ?? 0, stats?.inStockCount ?? 0);
  });
}

export async function createMenuCategory(input: CreateMenuCategoryInput) {
  const last = await MenuCategory.findOne().sort({ displayOrder: -1 }).select('displayOrder').exec();
  const nextOrder = last ? last.displayOrder + 1 : 0;
  const slug = input.slug ?? slugifyName(input.name);

  try {
    const created = await MenuCategory.create({
      name: input.name,
      slug,
      displayOrder: nextOrder,
      isActive: input.isActive ?? true,
    });
    return formatCategory(created, 0, 0);
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'CATEGORY_SLUG_IN_USE');
    throw error;
  }
}

export async function updateMenuCategory(id: string, input: UpdateMenuCategoryInput) {
  assertObjectId(id);

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.slug !== undefined) updates.slug = input.slug;
  if (input.isActive !== undefined) updates.isActive = input.isActive;

  try {
    const updated = await MenuCategory.findByIdAndUpdate(
      id,
      { $set: updates, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (!updated) throw new HttpError(404, 'CATEGORY_NOT_FOUND');

    const [itemCount, inStockCount] = await Promise.all([
      MenuItem.countDocuments({ categoryId: id }).exec(),
      MenuItem.countDocuments({ categoryId: id, isAvailable: true }).exec(),
    ]);
    return formatCategory(updated, itemCount, inStockCount);
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'CATEGORY_SLUG_IN_USE');
    throw error;
  }
}

export async function reorderMenuCategories(categoryIds: string[]) {
  const uniqueIds = new Set<string>();
  for (const id of categoryIds) {
    assertObjectId(id);
    if (uniqueIds.has(id)) throw new HttpError(400, 'INVALID_INPUT');
    uniqueIds.add(id);
  }

  const existingCount = await MenuCategory.countDocuments({ _id: { $in: categoryIds } }).exec();
  if (existingCount !== categoryIds.length) {
    throw new HttpError(404, 'CATEGORY_NOT_FOUND');
  }

  await MenuCategory.bulkWrite(
    categoryIds.map((id, index) => ({
      updateOne: {
        filter: { _id: new Types.ObjectId(id) },
        update: { $set: { displayOrder: index } },
      },
    })),
  );

  return listMenuCategories();
}

export async function deleteMenuCategory(id: string) {
  assertObjectId(id);

  const hasItems = await MenuItem.exists({ categoryId: id }).exec();
  if (hasItems) throw new HttpError(409, 'CATEGORY_HAS_ITEMS');

  const deleted = await MenuCategory.findByIdAndDelete(id).exec();
  if (!deleted) throw new HttpError(404, 'CATEGORY_NOT_FOUND');
  return { deletedId: deleted._id.toString() };
}

export async function listMenuItems(query: ListMenuItemsQuery) {
  const baseFilter: Record<string, unknown> = {};
  if (query.categoryId) {
    assertObjectId(query.categoryId);
    baseFilter.categoryId = new Types.ObjectId(query.categoryId);
  }

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    baseFilter.$or = [{ name: pattern }, { description: pattern }, { dietaryTags: pattern }];
  }

  const filter: Record<string, unknown> = { ...baseFilter };
  if (query.stock === 'in_stock') filter.isAvailable = true;
  else if (query.stock === 'sold_out') filter.isAvailable = false;

  const [items, allCount, inStockCount, soldOutCount] = await Promise.all([
    MenuItem.find(filter).sort({ createdAt: 1 }).exec(),
    MenuItem.countDocuments(baseFilter).exec(),
    MenuItem.countDocuments({ ...baseFilter, isAvailable: true }).exec(),
    MenuItem.countDocuments({ ...baseFilter, isAvailable: false }).exec(),
  ]);

  return {
    items: items.map(formatMenuItem),
    counts: {
      all: allCount,
      inStock: inStockCount,
      soldOut: soldOutCount,
    },
  };
}

export async function createMenuItem(input: CreateMenuItemInput) {
  assertObjectId(input.categoryId);

  const categoryExists = await MenuCategory.exists({ _id: input.categoryId }).exec();
  if (!categoryExists) throw new HttpError(404, 'CATEGORY_NOT_FOUND');

  const created = await MenuItem.create({
    categoryId: input.categoryId,
    name: input.name,
    description: input.description ?? '',
    priceLkr: input.priceLkr,
    imageUrl: input.imageUrl ?? null,
    dietaryTags: input.dietaryTags ?? [],
    isAvailable: input.isAvailable ?? true,
  });

  return formatMenuItem(created);
}

export async function updateMenuItem(id: string, input: UpdateMenuItemInput) {
  assertObjectId(id);

  if (input.categoryId !== undefined) {
    assertObjectId(input.categoryId);
    const categoryExists = await MenuCategory.exists({ _id: input.categoryId }).exec();
    if (!categoryExists) throw new HttpError(404, 'CATEGORY_NOT_FOUND');
  }

  const updates: Record<string, unknown> = {};
  if (input.categoryId !== undefined) updates.categoryId = input.categoryId;
  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description;
  if (input.priceLkr !== undefined) updates.priceLkr = input.priceLkr;
  if (input.imageUrl !== undefined) updates.imageUrl = input.imageUrl;
  if (input.dietaryTags !== undefined) updates.dietaryTags = input.dietaryTags;
  if (input.isAvailable !== undefined) updates.isAvailable = input.isAvailable;

  const updated = await MenuItem.findByIdAndUpdate(
    id,
    { $set: updates, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true },
  ).exec();
  if (!updated) throw new HttpError(404, 'MENU_ITEM_NOT_FOUND');

  return formatMenuItem(updated);
}

export async function deleteMenuItem(id: string) {
  assertObjectId(id);

  const deleted = await MenuItem.findByIdAndDelete(id).exec();
  if (!deleted) throw new HttpError(404, 'MENU_ITEM_NOT_FOUND');
  return { deletedId: deleted._id.toString() };
}
