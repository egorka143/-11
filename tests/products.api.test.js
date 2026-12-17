process.env.NODE_ENV = 'test';

const {
  request, app, sequelize, resetDb,
  createCategory, createProduct, uniq,
} = require('./helpers');

beforeAll(async () => { await sequelize.sync({ force: true }); });
afterEach(async () => { await resetDb(); });
afterAll(async () => { await sequelize.close(); });

describe('GET /api/products', () => {
  test('?active=false возвращает только неактивные товары', async () => {
    const category = await createCategory();
    await createProduct(category.id, { active: true });
    await createProduct(category.id, { active: false });

    const res = await request(app).get('/api/products?active=false');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].active).toBe(false);
  });

  test('?category=slug возвращает только товары указанной категории', async () => {
    const catA = await createCategory();
    const catB = await createCategory();
    await createProduct(catA.id);
    await createProduct(catA.id);
    await createProduct(catB.id);

    const res = await request(app).get(`/api/products?category=${catA.slug}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].category).toBeDefined();
    expect(res.body.data[0].category.slug).toBe(catA.slug);
  });
});

describe('GET /api/products/:id', () => {
  test('возвращает товар с вложенной категорией', async () => {
    const category = await createCategory();
    const product = await createProduct(category.id);

    const res = await request(app).get(`/api/products/${product.id}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.category).toBeDefined();
    expect(res.body.data.category.name).toBe(category.name);
  });

  test('возвращает 404 для несуществующего id', async () => {
    const res = await request(app).get('/api/products/99999');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

describe('POST /api/products', () => {
  test('возвращает 409 при дубликате SKU', async () => {
    const category = await createCategory();
    const sku = `SKU-${uniq()}`;

    const first = await request(app).post('/api/products').send({
      name: 'First Product',
      sku,
      price: 100,
      stock: 5,
      categoryId: category.id,
    });
    expect(first.status).toBe(201);

    const second = await request(app).post('/api/products').send({
      name: 'Second Product',
      sku,
      price: 200,
      stock: 3,
      categoryId: category.id,
    });

    expect(second.status).toBe(409);
    expect(second.body.success).toBe(false);
  });
});