import { Router } from 'express';
import { getRestaurantSettings } from '../services/settings.js';

export function publicSettingsRoutes() {
  const router = Router();

  // Public restaurant info
  router.get('/', async (_request, response) => {
    const settings = await getRestaurantSettings();
    response.json({
      name: settings.name,
      timezone: settings.timezone,
      bookingHours: settings.bookingHours,
    });
  });

  return router;
}
