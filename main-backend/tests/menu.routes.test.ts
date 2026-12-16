import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../src/config/env.js';
import { handleError } from '../src/middleware/errors.js';
import { adminRoutes } from '../src/routes/admin.js';
import type { AuthService, PublicUser } from '../src/services/auth.js';
import { HttpError } from '../src/utils/http-error.js';

const mockMenuService = vi.hoisted(() => ({
  listMenuCategories: vi.fn(),
  createMenuCategory: vi.fn(),
  updateMenuCategory: vi.fn(),
  reorderMenuCategories: vi.fn(),
  deleteMenuCategory: vi.fn(),
  listMenuItems: vi.fn(),
  createMenuItem: vi.fn(),
  updateMenuItem: vi.fn(),
  deleteMenuItem: vi.fn(),
}));

const mockStorageService = vi.hoisted(() => ({
  uploadMenuImage: vi.fn(),
}));

vi.mock('../src/services/menu.js', () => mockMenuService);
vi.mock('../src/services/storage.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/storage.js')>();
  return {
    ...actual,
    uploadMenuImage: mockStorageService.uploadMenuImage,
  };
});

const adminUser: PublicUser = {
  id: '507f1f77bcf86cd799439011',
  accountType: 'staff',
  name: 'Restora Admin',
  email: 'admin@restora.test',
  phone: null,
  role: 'admin',
};

const kitchenUser: PublicUser = {
  id: '507f1f77bcf86cd799439012',
  accountType: 'staff',
  name: 'Chef Kasun',
  email: 'chef@restora.test',
  phone: null,
  role: 'kitchen',
};

const testConfig: AppConfig = {
  port: 3000,
  mongoUri: 'mongodb://localhost:27017/restora-test',
  appOrigin: 'http://localhost:5173',
  appOrigins: ['http://localhost:5173'],
  jwtSecret: Buffer.alloc(32, 1),
  production: false,
  trustProxy: 0,
  cookieSameSite: 'lax',
  azureStorageConnectionString: 'DefaultEndpointsProtocol=https;AccountName=test;AccountKey=dGVzdA==;EndpointSuffix=core.windows.net',
  azureContainerName: 'images',
};

function buildTestApp() {
  const auth = {
    authenticate: vi.fn(async (token: string) => {
      if (token === 'admin-token') return adminUser;
      if (token === 'kitchen-token') return kitchenUser;
      throw new HttpError(401, 'AUTHENTICATION_REQUIRED');
    }),
  } as unknown as AuthService;

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/admin', adminRoutes(testConfig, auth));
  app.use(handleError);
  return app;
}

describe('Admin Menu API Routes', () => {
  const app = buildTestApp();
  const categoryId = '507f1f77bcf86cd799439021';
  const itemId = '507f1f77bcf86cd799439031';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // BE-MENU-01
  it('blocks unauthenticated and non-admin requests to menu endpoints', async () => {
    const unauthRes = await request(app).get('/api/admin/menu/categories');
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });

    const forbiddenRes = await request(app)
      .get('/api/admin/menu/categories')
      .set('Authorization', 'Bearer kitchen-token');
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body).toEqual({ error: 'FORBIDDEN' });
  });

  // BE-MENU-02
  it('validates category payload and rejects invalid slugs or unknown properties', async () => {
    const emptyName = await request(app)
      .post('/api/admin/menu/categories')
      .set('Authorization', 'Bearer admin-token')
      .send({ name: '   ' });
    expect(emptyName.status).toBe(400);
    expect(emptyName.body.error).toBe('INVALID_INPUT');
    expect(emptyName.body.fields).toContain('name');

    const badSlug = await request(app)
      .post('/api/admin/menu/categories')
      .set('Authorization', 'Bearer admin-token')
      .send({ name: 'Starters', slug: 'bad slug!' });
    expect(badSlug.status).toBe(400);
    expect(badSlug.body.fields).toContain('slug');

    const extraField = await request(app)
      .post('/api/admin/menu/categories')
      .set('Authorization', 'Bearer admin-token')
      .send({ name: 'Starters', unexpected: true });
    expect(extraField.status).toBe(400);
    expect(extraField.body.error).toBe('INVALID_INPUT');
  });

  it('creates, updates, reorders, and deletes menu categories for admins', async () => {
    const createdCategory = {
      id: categoryId,
      name: 'Main Courses',
      slug: 'main-courses',
      displayOrder: 0,
      isActive: true,
      itemCount: 0,
      inStockCount: 0,
    };
    mockMenuService.createMenuCategory.mockResolvedValue(createdCategory);

    const createRes = await request(app)
      .post('/api/admin/menu/categories')
      .set('Authorization', 'Bearer admin-token')
      .send({ name: 'Main Courses', isActive: true });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toEqual({ category: createdCategory });

    const secondId = '507f1f77bcf86cd799439022';
    mockMenuService.reorderMenuCategories.mockResolvedValue([
      { ...createdCategory, id: secondId, displayOrder: 0 },
      { ...createdCategory, displayOrder: 1 },
    ]);

    const reorderRes = await request(app)
      .patch('/api/admin/menu/categories/reorder')
      .set('Authorization', 'Bearer admin-token')
      .send({ categoryIds: [secondId, categoryId] });
    expect(reorderRes.status).toBe(200);
    expect(mockMenuService.reorderMenuCategories).toHaveBeenCalledWith([secondId, categoryId]);

    mockMenuService.deleteMenuCategory.mockRejectedValueOnce(new HttpError(409, 'CATEGORY_HAS_ITEMS'));
    const blockedDelete = await request(app)
      .delete(`/api/admin/menu/categories/${categoryId}`)
      .set('Authorization', 'Bearer admin-token');
    expect(blockedDelete.status).toBe(409);
    expect(blockedDelete.body).toEqual({ error: 'CATEGORY_HAS_ITEMS' });
  });

  // BE-MENU-06
  it('validates dish payloads, rejects unsafe image URLs, and creates/toggles menu items', async () => {
    const badItem = await request(app)
      .post('/api/admin/menu/items')
      .set('Authorization', 'Bearer admin-token')
      .send({
        categoryId,
        name: 'Chicken Kottu',
        priceLkr: -50,
        imageUrl: 'javascript:alert(1)',
      });
    expect(badItem.status).toBe(400);
    expect(badItem.body.error).toBe('INVALID_INPUT');
    expect(badItem.body.fields).toEqual(expect.arrayContaining(['priceLkr', 'imageUrl']));

    const createdItem = {
      id: itemId,
      categoryId,
      name: 'Chicken Kottu',
      description: 'Traditional shredded parotta',
      priceLkr: 1450,
      imageUrl: 'https://mywebappimages.blob.core.windows.net/images/menu/kottu.jpg',
      dietaryTags: ['Spicy', 'Popular'],
      isAvailable: true,
    };
    mockMenuService.createMenuItem.mockResolvedValue(createdItem);

    const createRes = await request(app)
      .post('/api/admin/menu/items')
      .set('Authorization', 'Bearer admin-token')
      .send({
        categoryId,
        name: 'Chicken Kottu',
        description: 'Traditional shredded parotta',
        priceLkr: 1450,
        imageUrl: createdItem.imageUrl,
        dietaryTags: ['Spicy', 'spicy', 'Popular'],
        isAvailable: true,
      });
    expect(createRes.status).toBe(201);
    expect(mockMenuService.createMenuItem).toHaveBeenCalledWith(
      expect.objectContaining({ dietaryTags: ['Spicy', 'Popular'] }),
    );

    mockMenuService.updateMenuItem.mockResolvedValue({ ...createdItem, isAvailable: false });
    const toggleRes = await request(app)
      .patch(`/api/admin/menu/items/${itemId}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ isAvailable: false });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.item.isAvailable).toBe(false);
  });

  // BE-MENU-08
  it('enforces image upload validation (missing file, unsupported MIME, >5MB) and returns Azure URL on success', async () => {
    const missingRes = await request(app)
      .post('/api/admin/menu/images')
      .set('Authorization', 'Bearer admin-token');
    expect(missingRes.status).toBe(400);
    expect(missingRes.body).toEqual({ error: 'IMAGE_REQUIRED' });

    const svgRes = await request(app)
      .post('/api/admin/menu/images')
      .set('Authorization', 'Bearer admin-token')
      .attach('image', Buffer.from('<svg></svg>'), {
        filename: 'evil.svg',
        contentType: 'image/svg+xml',
      });
    expect(svgRes.status).toBe(400);
    expect(svgRes.body).toEqual({ error: 'UNSUPPORTED_IMAGE_TYPE' });

    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1, 0xff);
    const largeRes = await request(app)
      .post('/api/admin/menu/images')
      .set('Authorization', 'Bearer admin-token')
      .attach('image', oversizedBuffer, {
        filename: 'large.png',
        contentType: 'image/png',
      });
    expect(largeRes.status).toBe(413);
    expect(largeRes.body).toEqual({ error: 'IMAGE_TOO_LARGE' });

    const expectedUrl = 'https://mywebappimages.blob.core.windows.net/images/menu/sample.webp';
    mockStorageService.uploadMenuImage.mockResolvedValue({ imageUrl: expectedUrl });

    const okRes = await request(app)
      .post('/api/admin/menu/images')
      .set('Authorization', 'Bearer admin-token')
      .attach('image', Buffer.from('fake-webp-bytes'), {
        filename: 'kottu.webp',
        contentType: 'image/webp',
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body).toEqual({ imageUrl: expectedUrl });
    expect(mockStorageService.uploadMenuImage).toHaveBeenCalledTimes(1);
  });
});
