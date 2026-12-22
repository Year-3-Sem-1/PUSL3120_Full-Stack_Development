import request from 'supertest';
import { MenuCategory, MenuItem } from '../../../src/model/index.js';
import { app, setUpTestApp } from '../../helpers/app.js';

setUpTestApp('pub_menu', [MenuCategory, MenuItem]);

async function seedCatalog() {
  const starters = await MenuCategory.create({
    name: 'Starters',
    slug: 'starters',
    sortOrder: 0,
    isActive: true,
  });
  const mains = await MenuCategory.create({
    name: 'Mains',
    slug: 'mains',
    sortOrder: 1,
    isActive: true,
  });
  const hidden = await MenuCategory.create({
    name: 'Seasonal Drafts',
    slug: 'seasonal-drafts',
    sortOrder: 2,
    isActive: false,
  });

  const arancini = await MenuItem.create({
    categoryId: starters._id,
    name: 'Truffle Arancini',
    description: 'Crispy saffron risotto spheres.',
    priceLkr: 1250,
    dietaryTags: ['Vegetarian'],
    isAvailable: true,
  });
  const salmon = await MenuItem.create({
    categoryId: mains._id,
    name: 'Herb Salmon',
    description: 'Pan-roasted salmon with citrus butter.',
    priceLkr: 2600,
    dietaryTags: ['Gluten-Free'],
    isAvailable: false,
  });
  await MenuItem.create({
    categoryId: hidden._id,
    name: 'Hidden Test Dish',
    description: 'Should not appear publicly.',
    priceLkr: 990,
    dietaryTags: [],
    isAvailable: true,
  });

  return { starters, mains, hidden, arancini, salmon };
}

describe('Public customer menu API (/api/menu)', () => {
  beforeEach(async () => {
    await MenuItem.deleteMany({}).exec();
    await MenuCategory.deleteMany({}).exec();
  });

  it('returns only active categories without authentication', async () => {
    await seedCatalog();

    const response = await request(app).get('/api/menu/categories').expect(200);

    expect(response.body.categories).toHaveLength(2);
    expect(response.body.categories.map((category: { name: string }) => category.name)).toEqual(['Starters', 'Mains']);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns only items belonging to active categories without authentication', async () => {
    await seedCatalog();

    const response = await request(app).get('/api/menu/items').expect(200);

    const names = response.body.items.map((item: { name: string }) => item.name).sort();
    expect(names).toEqual(['Herb Salmon', 'Truffle Arancini']);
  });

  it('filters items by categoryId', async () => {
    const { starters } = await seedCatalog();

    const response = await request(app).get(`/api/menu/items?categoryId=${starters._id.toString()}`).expect(200);

    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].name).toBe('Truffle Arancini');
  });

  it('filters items by stock status', async () => {
    await seedCatalog();

    const inStock = await request(app).get('/api/menu/items?stock=in_stock').expect(200);
    expect(inStock.body.items.map((item: { name: string }) => item.name)).toEqual(['Truffle Arancini']);

    const soldOut = await request(app).get('/api/menu/items?stock=sold_out').expect(200);
    expect(soldOut.body.items.map((item: { name: string }) => item.name)).toEqual(['Herb Salmon']);
  });

  it('filters items by search query', async () => {
    await seedCatalog();

    const response = await request(app).get('/api/menu/items?search=salmon').expect(200);

    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].name).toBe('Herb Salmon');
  });
});
