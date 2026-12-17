process.env.NODE_ENV = 'test';

const {
  request, app, sequelize, resetDb,
  createUser, createCategory, createProduct, uniq,
} = require('./helpers');

beforeAll(async () => { await sequelize.sync({ force: true }); });
afterEach(async () => { await resetDb(); });
afterAll(async () => { await sequelize.close(); });

describe('POST /api/users', () => {
  test('по умолчанию присваивает роль customer', async () => {
    const res = await request(app).post('/api/users').send({
      name: 'Alice',
      email: `alice${uniq()}@test.com`,
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('customer');
  });

  test('сохраняет явно заданную роль admin', async () => {
    const res = await request(app).post('/api/users').send({
      name: 'Admin',
      email: `admin${uniq()}@test.com`,
      role: 'admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('admin');
  });
});

describe('GET /api/users/:id', () => {
  test('возвращает пользователя с вложенными заказами и позициями', async () => {
    const user = await createUser();
    const category = await createCategory();
    const product = await createProduct(category.id);

    const orderRes = await request(app).post('/api/orders').send({
      userId: user.id,
      items: [{ productId: product.id, quantity: 2 }],
    });
    expect(orderRes.status).toBe(201);

    const res = await request(app).get(`/api/users/${user.id}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.orders).toBeDefined();
    expect(res.body.data.orders).toHaveLength(1);
    expect(res.body.data.orders[0].items).toHaveLength(1);
  });

  test('возвращает 404 для несуществующего id', async () => {
    const res = await request(app).get('/api/users/99999');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

describe('DELETE /api/users/:id', () => {
  test('возвращает 204 и реально удаляет запись', async () => {
    const user = await createUser();

    const res = await request(app).delete(`/api/users/${user.id}`);
    expect(res.status).toBe(204);

    const { User } = sequelize.models;
    const found = await User.findByPk(user.id);
    expect(found).toBeNull();
  });
});