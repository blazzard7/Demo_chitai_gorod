const express = require('express');
const session = require('express-session');
const { sequelize, User, Product, PickupPoint, Order, OrderItem } = require('./models');
const { Op } = require('sequelize');
const app = express();
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({ secret: 'c', resave: false, saveUninitialized: true }));
app.use((req, res, next) => { res.locals.user = req.session.user || null; next(); });

sequelize.authenticate().then(() => console.log('✅ Sequelize connected'));

// ---------- Авторизация ----------
app.get('/', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const role = req.session.user.role;
  res.redirect((role === 'admin' || role === 'manager') ? '/orders' : '/catalog');
});

app.get('/login', (req, res) => res.render('login', { error: null }));
app.post('/login', async (req, res) => {
  const user = await User.findOne({ where: { login: req.body.login, password: req.body.password } });
  if (user) { req.session.user = user; res.redirect('/'); }
  else res.render('login', { error: 'Неверный логин/пароль' });
});
app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/login'); });

// Middleware ролей
const auth = (req, res, next) => req.session.user ? next() : res.redirect('/login');
const manager = (req, res, next) => auth(req, res, () => ['manager','admin'].includes(req.session.user.role) ? next() : res.status(403).send('Доступ запрещён'));
const admin = (req, res, next) => auth(req, res, () => req.session.user.role === 'admin' ? next() : res.status(403).send('Доступ запрещён'));

// Каталог (для всех, но фильтры только для staff)
app.get('/catalog', async (req, res) => {
  const user = req.session.user;
  const isStaff = user && (user.role === 'admin' || user.role === 'manager');
  const where = {};
  let order = [];
  if (isStaff) {
    if (req.query.search) where.name = { [Op.like]: '%' + req.query.search + '%' };
    if (req.query.category) where.category = req.query.category;
    if (req.query.sort) order = [[req.query.sort, req.query.order === 'desc' ? 'DESC' : 'ASC']];
  }
  const products = await Product.findAll({ where, order });
  const categories = isStaff
    ? await Product.findAll({ attributes: ['category'], group: ['category'] })
    : [];
  res.render('catalog', { products, categories, search: req.query.search || '', category: req.query.category || '', sort: req.query.sort || '', order: req.query.order || 'asc', isStaff });
});

// Редирект старого /products на /catalog
app.get('/products', (req, res) => res.redirect('/catalog'));

// CRUD товаров (админ)
app.get('/products/add', admin, (req, res) => res.render('product_form', { product: null }));
app.post('/products/add', admin, async (req, res) => {
  await Product.create(req.body);
  res.redirect('/catalog');
});
app.get('/products/edit/:id', admin, async (req, res) => {
  const product = await Product.findByPk(req.params.id);
  res.render('product_form', { product });
});
app.post('/products/edit/:id', admin, async (req, res) => {
  await Product.update(req.body, { where: { id: req.params.id } });
  res.redirect('/catalog');
});
app.post('/products/delete/:id', admin, async (req, res) => {
  await Product.destroy({ where: { id: req.params.id } });
  res.redirect('/catalog');
});

// Заказы (менеджер/админ)
app.get('/orders', manager, async (req, res) => {
  const orders = await Order.findAll({
    include: [
      { model: User, as: 'client', attributes: ['fullName'] },
      { model: PickupPoint, as: 'pickupPoint', attributes: ['address'] }
    ],
    order: [['orderDate', 'DESC']]
  });
  res.render('orders', { orders });
});

// CRUD заказов (админ)
app.get('/orders/add', admin, async (req, res) => {
  const clients = await User.findAll({ where: { role: 'client' } });
  const pickupPoints = await PickupPoint.findAll();
  res.render('order_form', { order: null, clients, pickupPoints });
});
app.post('/orders/add', admin, async (req, res) => {
  await Order.create(req.body);
  res.redirect('/orders');
});
app.get('/orders/edit/:id', admin, async (req, res) => {
  const order = await Order.findByPk(req.params.id);
  const clients = await User.findAll({ where: { role: 'client' } });
  const pickupPoints = await PickupPoint.findAll();
  res.render('order_form', { order, clients, pickupPoints });
});
app.post('/orders/edit/:id', admin, async (req, res) => {
  await Order.update(req.body, { where: { id: req.params.id } });
  res.redirect('/orders');
});
app.post('/orders/delete/:id', admin, async (req, res) => {
  await OrderItem.destroy({ where: { orderId: req.params.id } });
  await Order.destroy({ where: { id: req.params.id } });
  res.redirect('/orders');
});

const PORT = 3000;
app.listen(PORT, () => console.log('http://localhost:' + PORT));
