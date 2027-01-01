import { type NextFunction, type Request, type Response, Router } from 'express';
import multer from 'multer';
import type { AppConfig } from '../config/env.js';
import { currentUser, requireAuth } from '../middleware/authentication.js';
import { requireRoles } from '../middleware/authorization.js';
import {
  getCustomerById,
  getStaffById,
  listCustomers,
  listCustomerSessions,
  listStaff,
  listStaffSessions,
  revokeCustomerSessions,
  revokeStaffSessions,
  setCustomerDisabled,
  setStaffDisabled,
  updateCustomer,
  updateStaff,
} from '../services/admin.js';
import { createStaffAccount, type AuthService } from '../services/auth.js';
import {
  createMenuCategory,
  createMenuItem,
  deleteMenuCategory,
  deleteMenuItem,
  listMenuCategories,
  listMenuItems,
  reorderMenuCategories,
  updateMenuCategory,
  updateMenuItem,
} from '../services/menu.js';
import { getRestaurantSettings, updateRestaurantSettings } from '../services/settings.js';
import { unpairTableDevice } from '../services/table-display.js';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, uploadMenuImage } from '../services/storage.js';
import { notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import {
  createAdminTable,
  deleteAdminTable,
  forceCloseAdminSession,
  markAdminTableReady,
  getAdminFloorTableById,
  listAdminFloorTables,
  releaseAdminReservation,
  seatAdminReservation,
  seedDefaultFloorTables,
  startAdminWalkInSession,
  updateAdminTable,
  updateAdminTableSplitMode,
} from '../services/floors.js';
import {
  listCustomersQuerySchema,
  listStaffQuerySchema,
  updateCustomerSchema,
  updateStaffSchema,
} from '../validators/admin.js';
import {
  createTableSchema,
  updateSplitModeSchema,
  updateTableSchema,
  walkInSessionSchema,
} from '../validators/floors.js';
import { staffRegistration } from '../validators/auth.js';
import {
  createMenuCategorySchema,
  createMenuItemSchema,
  listMenuItemsQuerySchema,
  reorderMenuCategoriesSchema,
  updateMenuCategorySchema,
  updateMenuItemSchema,
} from '../validators/menu.js';
import { updateSettingsSchema } from '../validators/settings.js';

export function adminRoutes(config: AppConfig, auth: AuthService) {
  const router = Router();
  router.use(requireAuth(auth), requireRoles('admin'));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    fileFilter: (_request, file, callback) => {
      if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
        callback(new HttpError(400, 'UNSUPPORTED_IMAGE_TYPE'));
        return;
      }
      callback(null, true);
    },
  });

  const handleImageUpload = (request: Request, response: Response, next: NextFunction) => {
    upload.single('image')(request, response, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(new HttpError(413, 'IMAGE_TOO_LARGE'));
          return;
        }
        next(new HttpError(400, 'INVALID_IMAGE_UPLOAD'));
        return;
      }
      if (error) {
        next(error);
        return;
      }
      next();
    });
  };

  // Restaurant settings (`_id: 'restaurant'`)
  router.get('/settings', async (_request, response) => {
    const settings = await getRestaurantSettings();
    response.json({ settings });
  });

  router.patch('/settings', async (request, response) => {
    const input = updateSettingsSchema.parse(request.body);
    const settings = await updateRestaurantSettings(input);
    response.json({ settings });
  });

  // Staff (kitchen | admin) in `users` collection
  router.post('/staff', async (request, response) => {
    const staff = staffRegistration.parse(request.body);
    const user = await createStaffAccount(staff, staff.role);
    response.status(201).json({ user });
  });

  router.get('/staff', async (request, response) => {
    const query = listStaffQuerySchema.parse(request.query);
    response.json(await listStaff(query));
  });

  router.get('/staff/:id', async (request, response) => {
    const user = await getStaffById(request.params.id);
    response.json({ user });
  });

  router.patch('/staff/:id', async (request, response) => {
    const input = updateStaffSchema.parse(request.body);
    const user = await updateStaff(request.params.id, currentUser(request).id, input);
    response.json({ user });
  });

  router.patch('/staff/:id/disable', async (request, response) => {
    const user = await setStaffDisabled(request.params.id, currentUser(request).id, true);
    response.json({ user });
  });

  router.patch('/staff/:id/enable', async (request, response) => {
    const user = await setStaffDisabled(request.params.id, currentUser(request).id, false);
    response.json({ user });
  });

  router.get('/staff/:id/sessions', async (request, response) => {
    const sessions = await listStaffSessions(request.params.id);
    response.json({ sessions });
  });

  router.post('/staff/:id/revoke-sessions', async (request, response) => {
    response.json(await revokeStaffSessions(request.params.id));
  });

  // Customers in `customers` collection
  router.get('/customers', async (request, response) => {
    const query = listCustomersQuerySchema.parse(request.query);
    response.json(await listCustomers(query));
  });

  router.get('/customers/:id', async (request, response) => {
    const customer = await getCustomerById(request.params.id);
    response.json({ customer });
  });

  router.patch('/customers/:id', async (request, response) => {
    const input = updateCustomerSchema.parse(request.body);
    const customer = await updateCustomer(request.params.id, input);
    response.json({ customer });
  });

  router.patch('/customers/:id/disable', async (request, response) => {
    const customer = await setCustomerDisabled(request.params.id, true);
    response.json({ customer });
  });

  router.patch('/customers/:id/enable', async (request, response) => {
    const customer = await setCustomerDisabled(request.params.id, false);
    response.json({ customer });
  });

  router.get('/customers/:id/sessions', async (request, response) => {
    const sessions = await listCustomerSessions(request.params.id);
    response.json({ sessions });
  });

  router.post('/customers/:id/revoke-sessions', async (request, response) => {
    response.json(await revokeCustomerSessions(request.params.id));
  });

  // Menu catalog categories & items (`menu_categories` and `menu_items`)
  router.get('/menu/categories', async (_request, response) => {
    const categories = await listMenuCategories();
    response.json({ categories });
  });

  router.post('/menu/categories', async (request, response) => {
    const input = createMenuCategorySchema.parse(request.body);
    const category = await createMenuCategory(input);
    response.status(201).json({ category });
  });

  router.patch('/menu/categories/reorder', async (request, response) => {
    const input = reorderMenuCategoriesSchema.parse(request.body);
    const categories = await reorderMenuCategories(input.categoryIds);
    response.json({ categories });
  });

  router.patch('/menu/categories/:id', async (request, response) => {
    const input = updateMenuCategorySchema.parse(request.body);
    const category = await updateMenuCategory(request.params.id, input);
    response.json({ category });
  });

  router.delete('/menu/categories/:id', async (request, response) => {
    response.json(await deleteMenuCategory(request.params.id));
  });

  router.get('/menu/items', async (request, response) => {
    const query = listMenuItemsQuerySchema.parse(request.query);
    response.json(await listMenuItems(query));
  });

  router.post('/menu/items', async (request, response) => {
    const input = createMenuItemSchema.parse(request.body);
    const item = await createMenuItem(input);
    response.status(201).json({ item });
  });

  router.patch('/menu/items/:id', async (request, response) => {
    const input = updateMenuItemSchema.parse(request.body);
    const item = await updateMenuItem(request.params.id, input);
    response.json({ item });
  });

  router.delete('/menu/items/:id', async (request, response) => {
    response.json(await deleteMenuItem(request.params.id));
  });

  router.post('/menu/images', handleImageUpload, async (request, response) => {
    if (!request.file) {
      throw new HttpError(400, 'IMAGE_REQUIRED');
    }
    const result = await uploadMenuImage(config, request.file);
    response.status(201).json(result);
  });

  // Live Floors & Tables Monitor
  router.get('/floors', async (_request, response) => {
    const tables = await listAdminFloorTables();
    response.json({ tables });
  });

  router.post('/floors/seed', async (_request, response) => {
    const result = await seedDefaultFloorTables();
    const tables = await listAdminFloorTables();
    response.json({ ...result, tables });
  });

  router.post('/tables', async (request, response) => {
    const input = createTableSchema.parse(request.body);
    const table = await createAdminTable(input);
    response.status(201).json({ table });
  });

  // Every successful change to a table below also updates its tablet at once.
  router.use('/tables/:id', (request, response, next) => {
    const tableId = request.params.id;
    response.on('finish', () => {
      if (request.method !== 'GET' && response.statusCode < 400) notifyTableChanged(tableId);
    });
    next();
  });

  router.patch('/tables/:id', async (request, response) => {
    const input = updateTableSchema.parse(request.body);
    const table = await updateAdminTable(request.params.id, input);
    response.json({ table });
  });

  router.delete('/tables/:id', async (request, response) => {
    const result = await deleteAdminTable(request.params.id);
    response.json(result);
  });

  router.post('/tables/:id/walk-in', async (request, response) => {
    const input = walkInSessionSchema.parse(request.body);
    const table = await startAdminWalkInSession(request.params.id, input);
    response.status(201).json({ table });
  });

  router.post('/tables/:id/seat-reservation', async (request, response) => {
    const table = await seatAdminReservation(request.params.id);
    response.json({ table });
  });

  router.post('/tables/:id/release-reservation', async (request, response) => {
    const table = await releaseAdminReservation(request.params.id);
    response.json({ table });
  });

  router.patch('/tables/:id/split-mode', async (request, response) => {
    const input = updateSplitModeSchema.parse(request.body);
    const table = await updateAdminTableSplitMode(request.params.id, input.splitMode);
    response.json({ table });
  });

  router.post('/tables/:id/force-close', async (request, response) => {
    const table = await forceCloseAdminSession(request.params.id);
    response.json({ table });
  });

  router.post('/tables/:id/mark-ready', async (request, response) => {
    response.json({ table: await markAdminTableReady(request.params.id) });
  });

  // Unpairs the table-display tablet; its device token stops working at once.
  router.delete('/tables/:id/device', async (request, response) => {
    await unpairTableDevice(request.params.id);
    response.json({ table: await getAdminFloorTableById(request.params.id) });
  });

  return router;
}
