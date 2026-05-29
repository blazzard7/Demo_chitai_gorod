const mysql = require('mysql2/promise');
const XLSX = require('xlsx');

(async () => {
  // Подключение к MySQL 
  const connection = await mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'andreaee228258', 
    database: 'chitaigorod'
  });

  console.log('✅ Подключено к MySQL');

  // Очистка таблиц
  await connection.execute('SET FOREIGN_KEY_CHECKS = 0');
  await connection.execute('TRUNCATE TABLE order_items');
  await connection.execute('TRUNCATE TABLE orders');
  await connection.execute('TRUNCATE TABLE products');
  await connection.execute('TRUNCATE TABLE users');
  await connection.execute('TRUNCATE TABLE pickup_points');
  await connection.execute('SET FOREIGN_KEY_CHECKS = 1');

  // ----- 1. Импорт пользователей -----
  const userWorkbook = XLSX.readFile('./user_import.xlsx');
  const userSheet = userWorkbook.Sheets[userWorkbook.SheetNames[0]];
  const users = XLSX.utils.sheet_to_json(userSheet);
  for (const row of users) {
    let role = 'client';
    if (row['Роль сотрудника'] === 'Администратор') role = 'admin';
    else if (row['Роль сотрудника'] === 'Менеджер') role = 'manager';
    await connection.execute(
      'INSERT INTO users (role, fullName, login, password) VALUES (?, ?, ?, ?)',
      [role, row['ФИО'], row['Логин'], row['Пароль']]
    );
  }
  console.log('✅ Импорт пользователей');

  // ----- 2. Импорт товаров -----
  const productWorkbook = XLSX.readFile('./Tovar.xlsx');
  const productSheet = productWorkbook.Sheets[productWorkbook.SheetNames[0]];
  const products = XLSX.utils.sheet_to_json(productSheet);
  for (const row of products) {
    await connection.execute(
      `INSERT INTO products 
      (article, name, unit, price, supplier, manufacturer, category, discount, stock, description, photo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row['Артикул'],
        row['Наименование товара'],
        row['Единица измерения'] || 'шт.',
        row['Цена'],
        row['Поставщик'],
        row['Производитель'],
        row['Категория товара'],
        row['Действующая скидка'] || 0,
        row['Кол-во на складе'] || 0,
        row['Описание товара'] || null,
        row['Фото'] || null
      ]
    );
  }
  console.log('✅ Импорт товаров');

  // ----- 3. Импорт пунктов выдачи -----
  const pointsWorkbook = XLSX.readFile('./Пункты выдачи_import.xlsx');
  const pointsSheet = pointsWorkbook.Sheets[pointsWorkbook.SheetNames[0]];
  const pointsRaw = XLSX.utils.sheet_to_json(pointsSheet, { header: 1 });
  for (let i = 0; i < pointsRaw.length; i++) {
    const address = pointsRaw[i][0];
    if (address && typeof address === 'string') {
      await connection.execute('INSERT INTO pickup_points (address) VALUES (?)', [address]);
    }
  }
  console.log('✅ Импорт пунктов выдачи');

  // ----- 4. Импорт заказов и позиций -----
  // Функция надёжного преобразования в дату MySQL (YYYY-MM-DD)
  function toMySQLDate(value) {
    if (!value) return null;
    // Если это число (Excel serial date)
    if (typeof value === 'number') {
      const date = new Date((value - 25569) * 86400000);
      if (!isNaN(date.getTime())) {
        return date.toISOString().split('T')[0];
      }
    }
    // Если строка
    if (typeof value === 'string') {
      let str = value.trim();
      // Формат DD.MM.YYYY
      let match = str.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
      if (match) {
        const [_, day, month, year] = match;
        // Проверка на корректность (30 февраля и т.д.)
        const testDate = new Date(`${year}-${month}-${day}`);
        if (!isNaN(testDate.getTime()) && testDate.getMonth() == month-1 && testDate.getDate() == day) {
          return `${year}-${month}-${day}`;
        } else {
          return null; // неверная дата
        }
      }
      // Формат YYYY-MM-DD
      match = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (match) {
        const [_, year, month, day] = match;
        const testDate = new Date(`${year}-${month}-${day}`);
        if (!isNaN(testDate.getTime())) return `${year}-${month}-${day}`;
        else return null;
      }
      // Формат с временем (YYYY-MM-DD HH:MM:SS)
      match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (match) {
        const [_, year, month, day] = match;
        return `${year}-${month}-${day}`;
      }
    }
    // Если уже Date объект
    if (value instanceof Date && !isNaN(value.getTime())) {
      return value.toISOString().split('T')[0];
    }
    return null;
  }

  const ordersWorkbook = XLSX.readFile('./Заказ_import.xlsx');
  const ordersSheet = ordersWorkbook.Sheets[ordersWorkbook.SheetNames[0]];
  const orders = XLSX.utils.sheet_to_json(ordersSheet);
  let orderCount = 0;
  for (const row of orders) {
    const orderNumber = row['Номер заказа'];
    
    // Получаем даты
    let orderDateRaw = row['Дата заказа'];
    let deliveryDateRaw = row['Дата доставки'];
    
    const orderDate = toMySQLDate(orderDateRaw);
    const deliveryDate = toMySQLDate(deliveryDateRaw);
    
    if (!orderDate) {
      console.warn(`⚠️ Пропущен заказ №${orderNumber}: неверная дата заказа "${orderDateRaw}"`);
      continue;
    }
    if (!deliveryDate) {
      console.warn(`⚠️ Пропущен заказ №${orderNumber}: неверная дата доставки "${deliveryDateRaw}"`);
      continue;
    }
    
    // Поиск клиента
    const [clientRows] = await connection.execute(
      'SELECT id FROM users WHERE fullName = ? AND role = "client"',
      [row['ФИО авторизированного клиента']]
    );
    if (clientRows.length === 0) {
      console.warn(`⚠️ Пропущен заказ №${orderNumber}: клиент не найден "${row['ФИО авторизированного клиента']}"`);
      continue;
    }
    const clientId = clientRows[0].id;
    
    // Поиск пункта выдачи
    const pointId = parseInt(row['Адрес пункта выдачи'], 10);
    const [pointRows] = await connection.execute('SELECT id FROM pickup_points WHERE id = ?', [pointId]);
    if (pointRows.length === 0) {
      console.warn(`⚠️ Пропущен заказ №${orderNumber}: пункт выдачи ID ${pointId} не найден`);
      continue;
    }
    
    const status = row['Статус заказа'] === 'Завершен' ? 'completed' : 'new';
    const pickupCode = String(row['Код для получения']).trim();
    
    // Вставка заказа
    const [orderResult] = await connection.execute(
      `INSERT INTO orders 
      (orderNumber, orderDate, deliveryDate, pickupPointId, clientId, pickupCode, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [orderNumber, orderDate, deliveryDate, pointId, clientId, pickupCode, status]
    );
    const orderId = orderResult.insertId;
    
    // Разбор позиций заказа
    const itemsStr = row['Артикул заказа'];
    const parts = itemsStr.split(',').map(s => s.trim());
    for (let i = 0; i < parts.length; i += 2) {
      const article = parts[i];
      const quantity = parseInt(parts[i+1], 10);
      const [prodRows] = await connection.execute('SELECT id FROM products WHERE article = ?', [article]);
      if (prodRows.length > 0) {
        await connection.execute(
          'INSERT INTO order_items (orderId, productId, quantity) VALUES (?, ?, ?)',
          [orderId, prodRows[0].id, quantity]
        );
      } else {
        console.warn(`⚠️ Товар с артикулом ${article} не найден (заказ ${orderNumber})`);
      }
    }
    orderCount++;
  }
  console.log(`✅ Импорт заказов и позиций: добавлено ${orderCount} заказов`);

  await connection.end();
  console.log('🎉 Импорт данных успешно завершён!');
})();