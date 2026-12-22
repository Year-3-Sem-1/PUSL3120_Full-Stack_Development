import { Router } from 'express';
import { listMenuCategories, listMenuItems } from '../services/menu.js';
import { listMenuItemsQuerySchema } from '../validators/menu.js';

export function publicMenuRoutes() {
  const router = Router();

  // Public catalog reads for the customer menu; no session or JWT is needed.
  router.get('/categories', async (_request, response) => {
    const categories = (await listMenuCategories()).filter((category) => category.isActive);
    response.json({ categories });
  });

  router.get('/items', async (request, response) => {
    const query = listMenuItemsQuerySchema.parse(request.query);
    const [categories, result] = await Promise.all([listMenuCategories(), listMenuItems(query)]);
    const activeCategoryIds = new Set(
      categories.filter((category) => category.isActive).map((category) => category.id),
    );
    const items = result.items.filter((item) => activeCategoryIds.has(item.categoryId));
    response.json({ ...result, items });
  });

  return router;
}
