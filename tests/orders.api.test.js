process.env.NODE_ENV = 'test';

const {
  request, app, sequelize, resetDb,
  createUser, createCategory, createProduct,
} = require('./helpers');

beforeAll(async () => { await sequelize.sync({ force: true }); });
afterEach(async () => { await resetDb(); });
afterAll(async () => { await sequelize.close(); });

describe('POST /api/orders', () => {
  test('создаёт заказ, уменьшает stock и считает totalAmount', async () => {
    const user = await createUser();
    const category = await createCategory();
    const product = await createProduct(category.id, { price: 100, stock: 10 });

    const res = await request(app).post('/api/orders').send({
      userId: user.id,
      items: [{ productId: product.id, quantity: 3 }],
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('pending');
    expect(Number(res.body.data.totalAmount)).toBe(300);
    expect(res.body.data.items).toHaveLength(1);

    const { Product } = sequelize.models;
    const updated = await Product.findByPk(product.id);
    expect(updated.stock).toBe(7);
  });

  test('с несуществующим userId возвращает 400 и не создаёт заказ', async () => {
    const category = await createCategory();
    const product = await createProduct(category.id);

    const res = await request(app).post('/api/orders').send({
      userId: 99999,
      items: [{ productId: product.id, quantity: 1 }],
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);

    const { Order, OrderItem } = sequelize.models;
    expect(await Order.count()).toBe(0);
    expect(await OrderItem.count()).toBe(0);
  });

  test('с несуществующим productId возвращает 400 и откатывает транзакцию', async () => {
    const user = await createUser();
    const category = await createCategory();
    const product = await createProduct(category.id, { stock: 10 });

    const res = await request(app).post('/api/orders').send({
      userId: user.id,
      items: [
        { productId: product.id, quantity: 1 },
        { productId: 99999, quantity: 1 },
      ],
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);

    const { Order, OrderItem, Product } = sequelize.models;
    expect(await Order.count()).toBe(0);
    expect(await OrderItem.count()).toBe(0);

    const unchanged = await Product.findByPk(product.id);
    expect(unchanged.stock).toBe(10);
  });

  test('без userId возвращает 400', async () => {
    const category = await createCategory();
    const product = await createProduct(category.id);

    const res = await request(app).post('/api/orders').send({
      items: [{ productId: product.id, quantity: 1 }],
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('не изменяет stock, если заказ не создан из-за ошибки', async () => {
    const user = await createUser();
    const category = await createCategory();
    const product = await createProduct(category.id, { stock: 5 });

    const res = await request(app).post('/api/orders').send({
      userId: user.id,
      items: [{ productId: product.id, quantity: 10 }],
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);

    const { Product, Order } = sequelize.models;
    const unchanged = await Product.findByPk(product.id);
    expect(unchanged.stock).toBe(5);
    expect(await Order.count()).toBe(0);
  });
});

describe('GET /api/orders/:id', () => {
  test('возвращает заказ с пользователем, позициями и товарами', async () => {
    const user = await createUser();
    const category = await createCategory();
    const product = await createProduct(category.id);

    const createRes = await request(app).post('/api/orders').send({
      userId: user.id,
      items: [{ productId: product.id, quantity: 1 }],
    });
    expect(createRes.status).toBe(201);

    const res = await request(app).get(`/api/orders/${createRes.body.data.id}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.items[0].product.sku).toBe(product.sku);
    expect(res.body.data.items[0].product.name).toBe(product.name);
  });
});

describe('DELETE /api/orders/:id', () => {
  test('возвращает 204 и каскадно удаляет позиции, товар не затронут', async () => {
    const user = await createUser();
    const category = await createCategory();
    const product = await createProduct(category.id);

    const createRes = await request(app).post('/api/orders').send({
      userId: user.id,
      items: [{ productId: product.id, quantity: 1 }],
    });
    const orderId = createRes.body.data.id;

    const res = await request(app).delete(`/api/orders/${orderId}`);
    expect(res.status).toBe(204);

    const { Order, OrderItem, Product } = sequelize.models;
    expect(await Order.count()).toBe(0);
    expect(await OrderItem.count()).toBe(0);
    expect(await Product.count()).toBe(1);
  });
});