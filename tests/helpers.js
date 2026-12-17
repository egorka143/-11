process.env.NODE_ENV = 'test';

const request = require('supertest');
const { sequelize } = require('../src/models');
const app = require('../src/app');

let seq = 0;
const uniq = () => `${Date.now()}_${++seq}`;

async function resetDb() {
  const { OrderItem, Order, Product, Category, User } = sequelize.models;
  await OrderItem.destroy({ where: {} });
  await Order.destroy({ where: {} });
  await Product.destroy({ where: {} });
  await Category.destroy({ where: {} });
  await User.destroy({ where: {} });
}

async function createUser(over = {}) {
  const res = await request(app).post('/api/users').send({
    name: 'Test User',
    email: `u${uniq()}@test.com`,
    ...over,
  });
  return res.body.data;
}

async function createCategory(over = {}) {
  const n = uniq();
  const res = await request(app).post('/api/categories').send({
    name: `Cat ${n}`,
    slug: `cat-${n}`,
    ...over,
  });
  return res.body.data;
}

async function createProduct(categoryId, over = {}) {
  const n = uniq();
  const res = await request(app).post('/api/products').send({
    name: `Product ${n}`,
    sku: `SKU-${n}`,
    price: 100,
    stock: 10,
    active: true,
    categoryId,
    ...over,
  });
  return res.body.data;
}

module.exports = {
  request, app, sequelize,
  resetDb, createUser, createCategory, createProduct, uniq,
};