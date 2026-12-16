import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../src/config/env.js';

const mockModels = vi.hoisted(() => ({
  MenuCategory: {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    countDocuments: vi.fn(),
    bulkWrite: vi.fn(),
    exists: vi.fn(),
    findByIdAndDelete: vi.fn(),
  },
  MenuItem: {
    aggregate: vi.fn(),
    countDocuments: vi.fn(),
    exists: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findByIdAndDelete: vi.fn(),
  },
}));

const mockAzure = vi.hoisted(() => ({
  fromConnectionString: vi.fn(),
  generateBlobSASQueryParameters: vi.fn(() => ({ toString: () => 'sv=2024-11-04&sp=r&sig=mock' })),
}));

vi.mock('../src/model/menu.js', () => mockModels);
vi.mock('@azure/storage-blob', () => ({
  BlobServiceClient: { fromConnectionString: mockAzure.fromConnectionString },
  BlobSASPermissions: { parse: vi.fn(() => 'r') },
  StorageSharedKeyCredential: class MockSharedKeyCredential {
    accountName: string;
    accountKey: string;
    constructor(accountName: string, accountKey: string) {
      this.accountName = accountName;
      this.accountKey = accountKey;
    }
  },
  generateBlobSASQueryParameters: mockAzure.generateBlobSASQueryParameters,
}));

import {
  createMenuCategory,
  deleteMenuCategory,
  listMenuItems,
  reorderMenuCategories,
  updateMenuItem,
} from '../src/services/menu.js';
import { uploadMenuImage } from '../src/services/storage.js';
import { HttpError } from '../src/utils/http-error.js';

function execChain<T>(value: T) {
  return {
    sort: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(value),
  };
}

describe('Admin Menu Services & Azure Storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // BE-MENU-03
  it('auto-generates category slug, increments displayOrder, and maps duplicate slugs to 409', async () => {
    mockModels.MenuCategory.findOne.mockReturnValue(execChain({ displayOrder: 2 }));
    mockModels.MenuCategory.create.mockResolvedValueOnce({
      _id: new Types.ObjectId('507f1f77bcf86cd799439021'),
      name: 'Main Courses!',
      slug: 'main-courses',
      displayOrder: 3,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const created = await createMenuCategory({ name: 'Main Courses!' });
    expect(created.slug).toBe('main-courses');
    expect(created.displayOrder).toBe(3);

    mockModels.MenuCategory.findOne.mockReturnValue(execChain(null));
    mockModels.MenuCategory.create.mockRejectedValueOnce({ code: 11000 });
    await expect(createMenuCategory({ name: 'Starters' })).rejects.toMatchObject({
      status: 409,
      code: 'CATEGORY_SLUG_IN_USE',
    });
  });

  // BE-MENU-04
  it('rejects duplicate or missing category IDs during reorder and writes sequential displayOrder', async () => {
    const id1 = '507f1f77bcf86cd799439021';
    const id2 = '507f1f77bcf86cd799439022';

    await expect(reorderMenuCategories([id1, id1])).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    mockModels.MenuCategory.countDocuments.mockReturnValueOnce(execChain(1));
    await expect(reorderMenuCategories([id1, id2])).rejects.toMatchObject({
      status: 404,
      code: 'CATEGORY_NOT_FOUND',
    });

    mockModels.MenuCategory.countDocuments.mockReturnValueOnce(execChain(2));
    mockModels.MenuCategory.bulkWrite.mockResolvedValueOnce({ ok: 1 });
    mockModels.MenuCategory.find.mockReturnValueOnce(execChain([]));
    mockModels.MenuItem.aggregate.mockReturnValueOnce(execChain([]));

    await reorderMenuCategories([id2, id1]);
    expect(mockModels.MenuCategory.bulkWrite).toHaveBeenCalledWith([
      { updateOne: { filter: { _id: new Types.ObjectId(id2) }, update: { $set: { displayOrder: 0 } } } },
      { updateOne: { filter: { _id: new Types.ObjectId(id1) }, update: { $set: { displayOrder: 1 } } } },
    ]);
  });

  // BE-MENU-05
  it('prevents deleting a category with dishes and deletes empty categories', async () => {
    const id = '507f1f77bcf86cd799439021';
    mockModels.MenuItem.exists.mockReturnValueOnce(execChain({ _id: 'dish-1' }));

    await expect(deleteMenuCategory(id)).rejects.toMatchObject({
      status: 409,
      code: 'CATEGORY_HAS_ITEMS',
    });

    mockModels.MenuItem.exists.mockReturnValueOnce(execChain(null));
    mockModels.MenuCategory.findByIdAndDelete.mockReturnValueOnce(
      execChain({ _id: new Types.ObjectId(id) }),
    );
    const result = await deleteMenuCategory(id);
    expect(result).toEqual({ deletedId: id });
  });

  // BE-MENU-07
  it('filters dishes by stock/search with counts and handles missing items on update', async () => {
    const categoryId = '507f1f77bcf86cd799439021';
    mockModels.MenuItem.find.mockReturnValueOnce(
      execChain([
        {
          _id: new Types.ObjectId('507f1f77bcf86cd799439031'),
          categoryId: new Types.ObjectId(categoryId),
          name: 'Spicy Mutton Curry',
          description: 'Slow-cooked mutton',
          priceLkr: 1850,
          imageUrl: null,
          dietaryTags: ['Spicy'],
          isAvailable: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    );
    mockModels.MenuItem.countDocuments
      .mockReturnValueOnce(execChain(3))
      .mockReturnValueOnce(execChain(2))
      .mockReturnValueOnce(execChain(1));

    const list = await listMenuItems({ categoryId, stock: 'sold_out', search: 'Mutton' });
    expect(list.items).toHaveLength(1);
    expect(list.counts).toEqual({ all: 3, inStock: 2, soldOut: 1 });

    mockModels.MenuItem.findByIdAndUpdate.mockReturnValueOnce(execChain(null));
    await expect(updateMenuItem('507f1f77bcf86cd799439031', { isAvailable: true })).rejects.toBeInstanceOf(
      HttpError,
    );
  });

  // BE-MENU-08 (service layer)
  it('uploads images to Azure Blob Storage and falls back to SAS URL when public access is disabled', async () => {
    const baseConfig: AppConfig = {
      port: 3000,
      mongoUri: 'mongodb://localhost:27017/restora-test',
      appOrigin: 'http://localhost:5173',
      appOrigins: ['http://localhost:5173'],
      jwtSecret: Buffer.alloc(32, 1),
      production: false,
      trustProxy: 0,
      cookieSameSite: 'lax',
      azureContainerName: 'images',
    };

    await expect(
      uploadMenuImage(baseConfig, { buffer: Buffer.from('abc'), mimetype: 'image/png' }),
    ).rejects.toMatchObject({ status: 503, code: 'IMAGE_STORAGE_NOT_CONFIGURED' });

    const uploadData = vi.fn().mockResolvedValue(undefined);
    const blobUrl = 'https://mywebappimages.blob.core.windows.net/images/menu/123.webp';
    const createIfNotExists = vi
      .fn()
      .mockRejectedValueOnce({ code: 'PublicAccessNotPermitted' })
      .mockResolvedValueOnce(undefined);
    const getProperties = vi.fn().mockResolvedValue({ blobPublicAccess: undefined });

    mockAzure.fromConnectionString.mockReturnValue({
      getContainerClient: () => ({
        createIfNotExists,
        getBlockBlobClient: () => ({ url: blobUrl, uploadData }),
        getProperties,
      }),
    });

    const configured: AppConfig = {
      ...baseConfig,
      azureStorageConnectionString:
        'DefaultEndpointsProtocol=https;AccountName=mywebappimages;AccountKey=c2VjcmV0;EndpointSuffix=core.windows.net',
    };

    const result = await uploadMenuImage(configured, {
      buffer: Buffer.from('webp-data'),
      mimetype: 'image/webp',
    });

    expect(createIfNotExists).toHaveBeenCalledTimes(2);
    expect(uploadData).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({
        blobHTTPHeaders: expect.objectContaining({ blobContentType: 'image/webp' }),
      }),
    );
    expect(result.imageUrl).toBe(`${blobUrl}?sv=2024-11-04&sp=r&sig=mock`);
  });
});
