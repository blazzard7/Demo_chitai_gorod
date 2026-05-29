-- Создание базы данных
CREATE DATABASE IF NOT EXISTS chitaigorod

-- Таблица пользователей
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    role ENUM('admin', 'manager', 'client', 'guest') NOT NULL,
    fullName VARCHAR(255) NOT NULL,
    login VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL
);

-- Таблица товаров
CREATE TABLE products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    article VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    unit VARCHAR(20) DEFAULT 'шт.',
    price DECIMAL(10,2) NOT NULL,
    supplier VARCHAR(255),
    manufacturer VARCHAR(255),
    category VARCHAR(100),
    discount INT DEFAULT 0,
    stock INT DEFAULT 0,
    description TEXT,
    photo VARCHAR(255)
);

-- Таблица пунктов выдачи
CREATE TABLE pickup_points (
    id INT AUTO_INCREMENT PRIMARY KEY,
    address VARCHAR(255) NOT NULL
);

-- Таблица заказов
CREATE TABLE orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    orderNumber INT NOT NULL,
    orderDate DATE NOT NULL,
    deliveryDate DATE NOT NULL,
    pickupPointId INT NOT NULL,
    clientId INT NOT NULL,
    pickupCode VARCHAR(10) NOT NULL,
    status ENUM('new', 'completed') DEFAULT 'new',
    FOREIGN KEY (pickupPointId) REFERENCES pickup_points(id),
    FOREIGN KEY (clientId) REFERENCES users(id)
);

-- Таблица позиций заказа
CREATE TABLE order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    orderId INT NOT NULL,
    productId INT NOT NULL,
    quantity INT NOT NULL,
    FOREIGN KEY (orderId) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (productId) REFERENCES products(id)
);