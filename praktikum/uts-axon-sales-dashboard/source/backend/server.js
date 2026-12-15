const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const { pool, testConnection } = require('./db');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const AUTH_TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET;
const SESSION_COOKIE_NAME = 'axon_session';
const SESSION_DURATION_SECONDS = 8 * 60 * 60;
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again later.' },
});

function getOrderDateFilter(query) {
  const normalizeDate = (value) => (value === '' || value === undefined ? null : value);
  const startDate = normalizeDate(query.startDate);
  const endDate = normalizeDate(query.endDate);
  const isValidDate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };

  if ((startDate && !isValidDate(startDate)) || (endDate && !isValidDate(endDate))) {
    return { error: 'Dates must use the valid YYYY-MM-DD format.' };
  }
  if (startDate && endDate && startDate > endDate) {
    return { error: 'startDate must be on or before endDate.' };
  }

  const conditions = [];
  const params = [];
  if (startDate) {
    conditions.push('o.orderDate >= ?');
    params.push(startDate);
  }
  if (endDate) {
    conditions.push('o.orderDate <= ?');
    params.push(endDate);
  }

  return {
    where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

function authIsConfigured() {
  return typeof AUTH_TOKEN_SECRET === 'string' && Buffer.byteLength(AUTH_TOKEN_SECRET, 'utf8') >= 32;
}

function getSessionToken(req) {
  const cookies = (req.headers.cookie || '').split(';');
  const sessionCookie = cookies.find((cookie) => cookie.trim().startsWith(`${SESSION_COOKIE_NAME}=`));
  return sessionCookie ? sessionCookie.trim().slice(SESSION_COOKIE_NAME.length + 1) : null;
}

function setSessionCookie(res, token, maxAge = SESSION_DURATION_SECONDS) {
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api',
    `Max-Age=${maxAge}`,
  ];
  if (process.env.AUTH_COOKIE_SECURE === 'true') cookieParts.push('Secure');
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function requireAuth(req, res, next) {
  if (!authIsConfigured()) {
    return res.status(503).json({ error: 'Authentication is not configured on the server.' });
  }

  const token = getSessionToken(req);
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  try {
    const payload = jwt.verify(token, AUTH_TOKEN_SECRET, { algorithms: ['HS256'] });
    const employeeNumber = Number(payload.sub);
    if (!Number.isSafeInteger(employeeNumber) || employeeNumber <= 0) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    req.auth = { employeeNumber };
    return next();
  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError' ||
      error.name === 'NotBeforeError'
    ) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    return next(error);
  }
}

// Middlewares
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());

// Request logger
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

// Root & Health check
app.get('/', (req, res) => {
  res.json({
    name: 'Axon Sales Dashboard - Backend API',
    status: 'online',
    version: '1.0.0',
    endpoints: [
      '/api/health',
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/me',
      '/api/sales-summary',
      '/api/top-products',
      '/api/top-customers',
      '/api/monthly-sales',
      '/api/revenue-by-productline',
      '/api/order-status-distribution',
      '/api/sales-by-country',
      '/api/top-sales-reps',
    ],
  });
});

app.get('/api/health', async (req, res) => {
  try {
    const [result] = await pool.query('SELECT 1 AS status');
    res.json({
      status: 'healthy',
      database: result[0]?.status === 1 ? 'connected' : 'unknown',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      database: 'disconnected',
      error: error.message,
      timestamp: new Date().toISOString(),
    });
  }
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  try {
    if (!authIsConfigured()) {
      return res.status(503).json({ error: 'Authentication is not configured on the server.' });
    }

    const employeeNumberValue = req.body?.employeeNumber;
    let employeeNumber = Number.NaN;
    if (
      typeof employeeNumberValue === 'number' ||
      (typeof employeeNumberValue === 'string' && /^\d+$/.test(employeeNumberValue))
    ) {
      employeeNumber = Number(employeeNumberValue);
    }
    const password = req.body?.password;
    if (
      !Number.isSafeInteger(employeeNumber) ||
      employeeNumber <= 0 ||
      typeof password !== 'string' ||
      password.length === 0 ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      return res.status(400).json({ error: 'Enter a valid employee number and password.' });
    }

    const [rows] = await pool.query(
      `
      SELECT employeeNumber, firstName, lastName, jobTitle, passwordHash
      FROM employees
      WHERE employeeNumber = ?
      LIMIT 1
      `,
      [employeeNumber]
    );
    const employee = rows[0];
    if (!employee?.passwordHash || !(await bcrypt.compare(password, employee.passwordHash))) {
      return res.status(401).json({ error: 'Employee number or password is incorrect.' });
    }

    const token = jwt.sign(
      { sub: String(employee.employeeNumber) },
      AUTH_TOKEN_SECRET,
      { algorithm: 'HS256', expiresIn: SESSION_DURATION_SECONDS }
    );
    setSessionCookie(res, token);
    res.json({
      user: {
        employeeNumber: employee.employeeNumber,
        firstName: employee.firstName,
        lastName: employee.lastName,
        jobTitle: employee.jobTitle,
      },
    });
  } catch (error) {
    console.error('[Error] /api/auth/login:', error.message);
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  setSessionCookie(res, '', 0);
  res.status(204).end();
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
      SELECT employeeNumber, firstName, lastName, jobTitle
      FROM employees
      WHERE employeeNumber = ?
      LIMIT 1
      `,
      [req.auth.employeeNumber]
    );
    if (!rows.length) return res.status(401).json({ error: 'Authentication required.' });
    res.json({ user: rows[0] });
  } catch (error) {
    console.error('[Error] /api/auth/me:', error.message);
    res.status(500).json({ error: 'Unable to retrieve the signed-in user.' });
  }
});

app.use('/api', requireAuth);

// Endpoint 1: Sales Summary (Total Revenue, Total Orders, Total Customers)
app.get('/api/sales-summary', async (req, res) => {
  try {
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(
      `
      SELECT
        ROUND(COALESCE(SUM(od.quantityOrdered * od.priceEach), 0), 2) AS totalRevenue,
        COUNT(DISTINCT o.orderNumber) AS totalOrders,
        COUNT(DISTINCT o.customerNumber) AS totalCustomers,
        COUNT(DISTINCT CASE
          WHEN o.shippedDate IS NOT NULL AND o.shippedDate > o.requiredDate
          THEN o.orderNumber
        END) AS lateOrders
      FROM orders o
      JOIN orderdetails od ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      `,
      dateFilter.params
    );

    const totalRevenue = Number(rows[0]?.totalRevenue || 0);
    const totalOrders = Number(rows[0]?.totalOrders || 0);
    const totalCustomers = Number(rows[0]?.totalCustomers || 0);
    const lateOrders = Number(rows[0]?.lateOrders || 0);
    const averageOrderValue = totalOrders ? totalRevenue / totalOrders : 0;

    const response = {
      totalRevenue,
      totalOrders,
      totalCustomers,
      averageOrderValue,
      lateOrders,
      total_revenue: totalRevenue,
      total_orders: totalOrders,
      total_customers: totalCustomers,
    };

    // Also attach data property to support frontend accessing res.data.data
    response.data = {
      totalRevenue,
      totalOrders,
      totalCustomers,
      averageOrderValue,
      lateOrders,
      total_revenue: totalRevenue,
      total_orders: totalOrders,
      total_customers: totalCustomers,
    };

    res.json(response);
  } catch (error) {
    console.error('[Error] /api/sales-summary:', error.message);
    res.status(500).json({ error: 'Failed to retrieve sales summary', details: error.message });
  }
});

// Endpoint 2: Top Products (Best-selling products)
app.get('/api/top-products', async (req, res) => {
  try {
    const limit = Math.max(1, parseInt(req.query.limit, 10) || 5);
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(
      `
      SELECT 
        p.productCode,
        p.productName,
        p.productLine,
        CAST(SUM(od.quantityOrdered) AS UNSIGNED) AS totalQuantity,
        CAST(SUM(od.quantityOrdered) AS UNSIGNED) AS total_quantity,
        CAST(SUM(od.quantityOrdered) AS UNSIGNED) AS quantity,
        ROUND(SUM(od.quantityOrdered * od.priceEach), 2) AS totalSales,
        ROUND(SUM(od.quantityOrdered * od.priceEach), 2) AS total_sales,
        ROUND(SUM(od.quantityOrdered * od.priceEach), 2) AS revenue
      FROM products p
      JOIN orderdetails od ON p.productCode = od.productCode
      JOIN orders o ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      GROUP BY p.productCode, p.productName, p.productLine
      ORDER BY totalQuantity DESC
      LIMIT ?
      `,
      [...dateFilter.params, limit]
    );

    const formattedRows = rows.map((row) => ({
      productCode: row.productCode,
      productName: row.productName,
      productLine: row.productLine,
      totalQuantity: Number(row.totalQuantity),
      total_quantity: Number(row.total_quantity),
      quantity: Number(row.quantity),
      totalSales: Number(row.totalSales),
      total_sales: Number(row.total_sales),
      revenue: Number(row.revenue),
    }));

    res.json(formattedRows);
  } catch (error) {
    console.error('[Error] /api/top-products:', error.message);
    res.status(500).json({ error: 'Failed to retrieve top products', details: error.message });
  }
});

app.get('/api/top-customers', async (req, res) => {
  try {
    const limit = Math.max(1, parseInt(req.query.limit, 10) || 5);
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(
      `
      SELECT
        c.customerNumber,
        c.customerName,
        c.country,
        COUNT(DISTINCT o.orderNumber) AS totalOrders,
        ROUND(COALESCE(SUM(od.quantityOrdered * od.priceEach), 0), 2) AS totalRevenue
      FROM customers c
      JOIN orders o ON c.customerNumber = o.customerNumber
      JOIN orderdetails od ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      GROUP BY c.customerNumber, c.customerName, c.country
      ORDER BY totalRevenue DESC, totalOrders DESC
      LIMIT ?
      `,
      [...dateFilter.params, limit]
    );

    res.json(rows.map((row) => ({
      customerNumber: row.customerNumber,
      customerName: row.customerName,
      country: row.country,
      totalOrders: Number(row.totalOrders),
      totalRevenue: Number(row.totalRevenue),
    })));
  } catch (error) {
    console.error('[Error] /api/top-customers:', error.message);
    res.status(500).json({ error: 'Failed to retrieve top customers', details: error.message });
  }
});

// Endpoint 3: Monthly Sales (Monthly sales trend)
app.get('/api/monthly-sales', async (req, res) => {
  try {
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(`
      SELECT 
        DATE_FORMAT(o.orderDate, '%Y-%m') AS month,
        DATE_FORMAT(o.orderDate, '%b %Y') AS monthName,
        DATE_FORMAT(o.orderDate, '%b %Y') AS month_name,
        ROUND(COALESCE(SUM(od.quantityOrdered * od.priceEach), 0), 2) AS totalSales,
        ROUND(COALESCE(SUM(od.quantityOrdered * od.priceEach), 0), 2) AS total_sales,
        ROUND(COALESCE(SUM(od.quantityOrdered * od.priceEach), 0), 2) AS revenue,
        COUNT(DISTINCT o.orderNumber) AS totalOrders,
        COUNT(DISTINCT o.orderNumber) AS total_orders
      FROM orders o
      JOIN orderdetails od ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      GROUP BY DATE_FORMAT(o.orderDate, '%Y-%m'), DATE_FORMAT(o.orderDate, '%b %Y')
      ORDER BY month ASC
    `, dateFilter.params);

    const formattedRows = rows.map((row) => ({
      month: row.month,
      monthName: row.monthName,
      month_name: row.month_name,
      totalSales: Number(row.totalSales),
      total_sales: Number(row.total_sales),
      revenue: Number(row.revenue),
      totalOrders: Number(row.totalOrders),
      total_orders: Number(row.total_orders),
    }));

    res.json(formattedRows);
  } catch (error) {
    console.error('[Error] /api/monthly-sales:', error.message);
    res.status(500).json({ error: 'Failed to retrieve monthly sales', details: error.message });
  }
});

// Endpoint 4: Revenue per Kategori Produk (Product Line Share)
app.get('/api/revenue-by-productline', async (req, res) => {
  try {
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(`
      SELECT 
        p.productLine,
        ROUND(SUM(od.quantityOrdered * od.priceEach), 2) AS totalRevenue,
        CAST(SUM(od.quantityOrdered) AS UNSIGNED) AS totalQuantity
      FROM products p
      JOIN orderdetails od ON p.productCode = od.productCode
      JOIN orders o ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      GROUP BY p.productLine
      ORDER BY totalRevenue DESC
    `, dateFilter.params);

    const totalRevAll = rows.reduce((sum, r) => sum + Number(r.totalRevenue), 0);

    const formattedRows = rows.map((row) => {
      const revenue = Number(row.totalRevenue);
      return {
        productLine: row.productLine,
        name: row.productLine,
        totalRevenue: revenue,
        revenue,
        totalQuantity: Number(row.totalQuantity),
        percentage: totalRevAll > 0 ? Number(((revenue / totalRevAll) * 100).toFixed(1)) : 0,
      };
    });

    res.json(formattedRows);
  } catch (error) {
    console.error('[Error] /api/revenue-by-productline:', error.message);
    res.status(500).json({ error: 'Failed to retrieve revenue by product line', details: error.message });
  }
});

// Endpoint 5: Distribusi Status Pemenuhan Pesanan (Order Fulfillment Status)
app.get('/api/order-status-distribution', async (req, res) => {
  try {
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(`
      SELECT 
        status,
        COUNT(orderNumber) AS totalOrders
      FROM orders o
      ${dateFilter.where}
      GROUP BY status
      ORDER BY totalOrders DESC
    `, dateFilter.params);

    const totalOrdersAll = rows.reduce((sum, r) => sum + Number(r.totalOrders), 0);

    const formattedRows = rows.map((row) => {
      const count = Number(row.totalOrders);
      return {
        status: row.status,
        name: row.status,
        totalOrders: count,
        count,
        percentage: totalOrdersAll > 0 ? Number(((count / totalOrdersAll) * 100).toFixed(1)) : 0,
      };
    });

    res.json(formattedRows);
  } catch (error) {
    console.error('[Error] /api/order-status-distribution:', error.message);
    res.status(500).json({ error: 'Failed to retrieve order status distribution', details: error.message });
  }
});

// Endpoint 6: Top 10 Pasar / Negara Berdasarkan Revenue
app.get('/api/sales-by-country', async (req, res) => {
  try {
    const limit = Math.max(1, parseInt(req.query.limit, 10) || 10);
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(
      `
      SELECT 
        c.country,
        COUNT(DISTINCT c.customerNumber) AS totalCustomers,
        COUNT(DISTINCT o.orderNumber) AS totalOrders,
        ROUND(SUM(od.quantityOrdered * od.priceEach), 2) AS totalRevenue
      FROM customers c
      JOIN orders o ON c.customerNumber = o.customerNumber
      JOIN orderdetails od ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      GROUP BY c.country
      ORDER BY totalRevenue DESC
      LIMIT ?
      `,
      [...dateFilter.params, limit]
    );

    const formattedRows = rows.map((row) => ({
      country: row.country,
      name: row.country,
      totalCustomers: Number(row.totalCustomers),
      totalOrders: Number(row.totalOrders),
      totalRevenue: Number(row.totalRevenue),
      revenue: Number(row.totalRevenue),
    }));

    res.json(formattedRows);
  } catch (error) {
    console.error('[Error] /api/sales-by-country:', error.message);
    res.status(500).json({ error: 'Failed to retrieve sales by country', details: error.message });
  }
});

// Endpoint 7: Leaderboard Top Sales Representative
app.get('/api/top-sales-reps', async (req, res) => {
  try {
    const limit = Math.max(1, parseInt(req.query.limit, 10) || 6);
    const dateFilter = getOrderDateFilter(req.query);
    if (dateFilter.error) return res.status(400).json({ error: dateFilter.error });

    const [rows] = await pool.query(
      `
      SELECT 
        CONCAT(e.firstName, ' ', e.lastName) AS salesRepName,
        e.jobTitle,
        COUNT(DISTINCT c.customerNumber) AS totalClients,
        COUNT(DISTINCT o.orderNumber) AS totalOrders,
        ROUND(COALESCE(SUM(od.quantityOrdered * od.priceEach), 0), 2) AS totalRevenue
      FROM employees e
      JOIN customers c ON e.employeeNumber = c.salesRepEmployeeNumber
      JOIN orders o ON c.customerNumber = o.customerNumber
      JOIN orderdetails od ON o.orderNumber = od.orderNumber
      ${dateFilter.where}
      GROUP BY e.employeeNumber, salesRepName, e.jobTitle
      ORDER BY totalRevenue DESC
      LIMIT ?
      `,
      [...dateFilter.params, limit]
    );

    const formattedRows = rows.map((row) => ({
      salesRepName: row.salesRepName,
      name: row.salesRepName,
      jobTitle: row.jobTitle,
      totalClients: Number(row.totalClients),
      totalOrders: Number(row.totalOrders),
      totalRevenue: Number(row.totalRevenue),
      revenue: Number(row.totalRevenue),
    }));

    res.json(formattedRows);
  } catch (error) {
    console.error('[Error] /api/top-sales-reps:', error.message);
    res.status(500).json({ error: 'Failed to retrieve top sales reps', details: error.message });
  }
});

async function ensureEmployeePasswordHashColumn() {
  const [columns] = await pool.query(`
    SELECT COLUMN_NAME
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'employees'
      AND COLUMN_NAME = 'passwordHash'
  `);

  if (!columns.length) {
    await pool.query('ALTER TABLE employees ADD COLUMN passwordHash VARCHAR(255) NULL');
  }
}

async function seedDemoEmployee() {
  const employeeNumberValue = process.env.DEMO_EMPLOYEE_NUMBER?.trim();
  const password = process.env.DEMO_EMPLOYEE_PASSWORD;
  const hasEmployeeNumber = Boolean(employeeNumberValue);
  const hasPassword = typeof password === 'string' && password.length > 0;
  if (!hasEmployeeNumber && !hasPassword) {
    console.warn('[Auth] Demo account seed skipped; configure DEMO_EMPLOYEE_NUMBER and DEMO_EMPLOYEE_PASSWORD.');
    return;
  }
  if (!hasEmployeeNumber || !hasPassword || !/^\d+$/.test(employeeNumberValue)) {
    throw new Error('Both DEMO_EMPLOYEE_NUMBER and DEMO_EMPLOYEE_PASSWORD must be configured.');
  }

  const employeeNumber = Number(employeeNumberValue);
  const passwordBytes = Buffer.byteLength(password, 'utf8');
  if (!Number.isSafeInteger(employeeNumber) || employeeNumber <= 0) {
    throw new Error('DEMO_EMPLOYEE_NUMBER must identify an existing employee.');
  }
  if (passwordBytes < 12 || passwordBytes > 72) {
    throw new Error('DEMO_EMPLOYEE_PASSWORD must be 12-72 bytes long.');
  }

  const [employees] = await pool.query(
    'SELECT employeeNumber FROM employees WHERE employeeNumber = ? LIMIT 1',
    [employeeNumber]
  );
  if (!employees.length) {
    throw new Error('DEMO_EMPLOYEE_NUMBER does not match an employee in the database.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    'UPDATE employees SET passwordHash = ? WHERE employeeNumber = ?',
    [passwordHash, employeeNumber]
  );
  console.log(`[Auth] Demo login configured for employee ${employeeNumber}.`);
}

async function startServer() {
  const connected = await testConnection();
  if (!connected) throw new Error('Database connection is unavailable.');

  await ensureEmployeePasswordHashColumn();
  await seedDemoEmployee();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Express Backend running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('[Startup] Backend failed to start:', error.message);
  process.exitCode = 1;
});
