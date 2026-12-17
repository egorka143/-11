process.env.NODE_ENV = 'test';

const {
  request, app, sequelize, resetDb,
  createCategory, createProduct, uniq,
} = require('./helpers');

beforeAll(async () => { await sequelize.sync({ force: true }); });
afterEach(async () => { await resetDb(); });
afterAll(async () => { await sequelize.close(); });

describe('POST /api/categories', () => {
  test('создаёт категорию и возвращает 201 с data', async () => {
    const n = uniq();
    const res = await request(app).post('/api/categories').send({
      name: `Electronics ${n}`,
      slug: `electronics-${n}`,
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.slug).toBe(`electronics-${n}`);
  });

  test('возвращает 409 при дубликате slug с другим именем', async () => {
    const n = uniq();
    await createCategory({ name: `Books ${n}`, slug: `shared-${n}` });

    const res = await request(app).post('/api/categories').send({
      name: `Different ${n}`,
      slug: `shared-${n}`,
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });
});

describe('DELETE /api/categories/:id', () => {
  test('возвращает 404 для несуществующего id', async () => {
    const res = await request(app).delete('/api/categories/99999');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  test('возвращает 409, если в категории есть товары (RESTRICT)', async () => {
    const category = await createCategory();
    await createProduct(category.id);

    const res = await request(app).delete(`/api/categories/${category.id}`);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.toLowerCase()).toContain('product');

    const { Category } = sequelize.models;
    const stillThere = await Category.findByPk(category.id);
    expect(stillThere).not.toBeNull();
  });
});