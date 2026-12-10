import { Router } from 'express';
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
import { getRestaurantSettings, updateRestaurantSettings } from '../services/settings.js';
import {
  listCustomersQuerySchema,
  listStaffQuerySchema,
  updateCustomerSchema,
  updateStaffSchema,
} from '../validators/admin.js';
import { staffRegistration } from '../validators/auth.js';
import { updateSettingsSchema } from '../validators/settings.js';

export function adminRoutes(auth: AuthService) {
  const router = Router();
  router.use(requireAuth(auth), requireRoles('admin'));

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

  return router;
}