process.env.NODE_ENV = 'test';

const { Sequelize } = require('sequelize');
const { sequelize } = require('../src/models');
const { User, Category, Product, Order, OrderItem } = sequelize.models;

let seq = 0;
const uniq = () => `${Date.now()}_${++seq}`;

const makeUser = (email = `u${uniq()}@test.com`, name = 'Test User') =>
  User.create({ name, email, role: 'customer' });

const makeCategory = (name = `Cat ${uniq()}`, slug = `cat-${uniq()}`) =>
  Category.create({ name, slug });

const makeProduct = (categoryId, overrides = {}) => {
  const n = uniq();
  return Product.create({
    name: `Product ${n}`,
    sku: `SKU-${n}`,
    price: 100,
    stock: 10,
    active: true,
    categoryId,
    ...overrides,
  });
};

const makeOrder = (userId, overrides = {}) =>
  Order.create({ userId, status: 'pending', totalAmount: 0, ...overrides });

const makeOrderItem = (orderId, productId, overrides = {}) =>
  OrderItem.create({ orderId, productId, quantity: 1, unitPrice: 100, ...overrides });

beforeAll(async () => {
  await sequelize.sync({ force: true });
});

afterEach(async () => {
  await OrderItem.destroy({ where: {} });
  await Order.destroy({ where: {} });
  await Product.destroy({ where: {} });
  await Category.destroy({ where: {} });
  await User.destroy({ where: {} });
});

afterAll(async () => {
  await sequelize.close();
});

// ===== УРОВЕНЬ 1 =====
describe('Уровень 1. Ограничения моделей', () => {
  test('1. создаёт пользователя с валидными данными и возвращает id', async () => {
    const u = await User.create({ name: 'Alice', email: 'alice@test.com' });
    expect(u.id).toBeDefined();
    expect(u.role).toBe('customer');
  });

  test('2. отклоняет невалидный email', async () => {
    await expect(
      User.create({ name: 'Bad', email: 'not-an-email' })
    ).rejects.toThrow(Sequelize.SequelizeValidationError);
  });

  test('3. отклоняет дублирующийся email', async () => {
    await User.create({ name: 'First', email: 'dup@test.com' });
    await expect(
      User.create({ name: 'Second', email: 'dup@test.com' })
    ).rejects.toThrow();
  });

  test('4. категория: уникальность slug и name независимо', async () => {
    await Category.create({ name: 'Electronics', slug: 'electronics' });
    await expect(Category.create({ name: 'OtherName', slug: 'electronics' })).rejects.toThrow();
    await expect(Category.create({ name: 'Electronics', slug: 'other-slug' })).rejects.toThrow();
  });

  test('5. отклоняет продукт с отрицательной ценой', async () => {
    const c = await makeCategory();
    await expect(makeProduct(c.id, { price: -10 }))
      .rejects.toThrow(Sequelize.SequelizeValidationError);
  });

  test('6. отклоняет продукт с отрицательным stock', async () => {
    const c = await makeCategory();
    await expect(makeProduct(c.id, { stock: -5 }))
      .rejects.toThrow(Sequelize.SequelizeValidationError);
  });

  test('7. создаёт продукт с валидной категорией и связывает', async () => {
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    expect(p.categoryId).toBe(c.id);
  });

  test('8. отклоняет продукт с несуществующим categoryId', async () => {
    const n = uniq();
    await expect(Product.create({
      name: `Ghost ${n}`, sku: `SKU-${n}`, price: 10, stock: 1, active: true, categoryId: 9999,
    })).rejects.toThrow(Sequelize.ForeignKeyConstraintError);
  });

  test('9. отклоняет OrderItem с quantity = 0', async () => {
    const u = await makeUser();
    const o = await makeOrder(u.id);
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    await expect(makeOrderItem(o.id, p.id, { quantity: 0 }))
      .rejects.toThrow(Sequelize.SequelizeValidationError);
  });

  test('10. отклоняет OrderItem с несуществующим productId', async () => {
    const u = await makeUser();
    const o = await makeOrder(u.id);
    await expect(makeOrderItem(o.id, 9999))
      .rejects.toThrow(Sequelize.ForeignKeyConstraintError);
  });
});

describe('Уровень 2. Каскады CASCADE', () => {
  test('11. удаление пользователя каскадно удаляет его заказы', async () => {
    const u = await makeUser();
    await makeOrder(u.id, { totalAmount: 10 });
    await makeOrder(u.id, { totalAmount: 20 });
    await u.destroy();
    expect(await Order.count({ where: { userId: u.id } })).toBe(0);
  });

  test('12. удаление пользователя каскадно удаляет заказы и позиции', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    const o = await makeOrder(u.id);
    await makeOrderItem(o.id, p.id, { quantity: 3, unitPrice: 5 });
    await u.destroy();
    expect(await Order.count()).toBe(0);
    expect(await OrderItem.count()).toBe(0);
  });

  test('13. удаление заказа каскадно удаляет его позиции', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    const o = await makeOrder(u.id);
    await makeOrderItem(o.id, p.id, { quantity: 1, unitPrice: 5 });
    await makeOrderItem(o.id, p.id, { quantity: 2, unitPrice: 5 });
    await makeOrderItem(o.id, p.id, { quantity: 3, unitPrice: 5 });
    await o.destroy();
    expect(await OrderItem.count({ where: { orderId: o.id } })).toBe(0);
  });

  test('14. удаление пользователя не затрагивает товары и категории', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    await makeProduct(c.id);
    const prodBefore = await Product.count();
    const catBefore = await Category.count();
    await u.destroy();
    expect(await Product.count()).toBe(prodBefore);
    expect(await Category.count()).toBe(catBefore);
  });

  test('15. удаление заказа одного пользователя не затрагивает другого', async () => {
    const u1 = await makeUser();
    const u2 = await makeUser();
    const o1 = await makeOrder(u1.id);
    const o2 = await makeOrder(u2.id);
    await o1.destroy();
    expect(await Order.count({ where: { userId: u2.id } })).toBe(1);
    expect(await Order.findByPk(o2.id)).not.toBeNull();
  });
});

describe('Уровень 3. Ограничения RESTRICT', () => {
  test('16. нельзя удалить категорию с товарами', async () => {
    const c = await makeCategory();
    await makeProduct(c.id);
    await expect(c.destroy()).rejects.toThrow();
  });

  test('17. можно удалить категорию после удаления её товаров', async () => {
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    await p.destroy();
    await c.destroy();
    expect(await Category.count({ where: { id: c.id } })).toBe(0);
  });

  test('18. нельзя удалить товар, присутствующий в заказе', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    const o = await makeOrder(u.id);
    await makeOrderItem(o.id, p.id);
    await expect(p.destroy()).rejects.toThrow();
  });

  test('19. можно удалить товар вне заказов', async () => {
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    await p.destroy();
    expect(await Product.count({ where: { id: p.id } })).toBe(0);
  });

  test('20. удаление заказа снимает RESTRICT с товара', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    const o = await makeOrder(u.id);
    await makeOrderItem(o.id, p.id);
    await expect(p.destroy()).rejects.toThrow();
    await o.destroy();
    await p.destroy();
    expect(await Product.count({ where: { id: p.id } })).toBe(0);
  });
});

describe('Уровень 4. Ассоциации и агрегаты', () => {
  test('21. Order.findAll с include items и product', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    const p = await makeProduct(c.id, { name: 'Phone', price: 500 });
    const o = await makeOrder(u.id, { totalAmount: 1000 });
    await makeOrderItem(o.id, p.id, { quantity: 2, unitPrice: 500 });

    const orders = await Order.findAll({
      include: [{ model: OrderItem, as: 'items',
        include: [{ model: Product, as: 'product' }] }],
    });
    expect(orders).toHaveLength(1);
    expect(orders[0].items[0].product.name).toBe('Phone');
    expect(orders[0].items[0].quantity).toBe(2);
  });

  test('22. User.findByPk с include orders и вложенным items', async () => {
    const u = await makeUser();
    const c = await makeCategory();
    const p = await makeProduct(c.id);
    const o1 = await makeOrder(u.id);
    const o2 = await makeOrder(u.id);
    await makeOrderItem(o1.id, p.id, { quantity: 1 });
    await makeOrderItem(o2.id, p.id, { quantity: 2 });

    const found = await User.findByPk(u.id, {
      include: [{ model: Order, as: 'orders',
        include: [{ model: OrderItem, as: 'items' }] }],
    });
    expect(found.orders).toHaveLength(2);
    expect(found.orders[0].items.length).toBeGreaterThan(0);
  });

  test('23. Product.findAll с include category и where по slug', async () => {
    const cA = await makeCategory();
    const cB = await makeCategory();
    await makeProduct(cA.id);
    await makeProduct(cA.id);
    await makeProduct(cB.id);

    const list = await Product.findAll({
      include: [{ model: Category, as: 'category', where: { slug: cA.slug } }],
    });
    expect(list).toHaveLength(2);
    expect(list.every(x => x.category.slug === cA.slug)).toBe(true);
  });

  test('24. Product.findAll с active: false', async () => {
    const c = await makeCategory();
    await makeProduct(c.id, { active: true });
    await makeProduct(c.id, { active: true });
    await makeProduct(c.id, { active: false });

    const inactive = await Product.findAll({ where: { active: false } });
    expect(inactive).toHaveLength(1);
    expect(inactive[0].active).toBe(false);
  });
});