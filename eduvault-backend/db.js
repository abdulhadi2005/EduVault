const mysql = require('mysql2');
const env = require('./config/env');
const logger = require('./utils/logger');

const pool = mysql.createPool({
  host: env.database.host,
  user: env.database.user,
  password: env.database.password,
  database: env.database.name,
  port: env.database.port,
  waitForConnections: true,
  connectionLimit: env.database.connectionLimit,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

const db = pool.promise();

async function testConnection() {
  const connection = await db.getConnection();
  connection.release();
  logger.info('Connected to MySQL database');
}

async function healthCheck() {
  const started = Date.now();
  await db.query('SELECT 1 AS ok');
  return { ok: true, latencyMs: Date.now() - started };
}

if (process.env.NODE_ENV !== 'test') {
  testConnection().catch((err) => {
    logger.error('Database connection failed', { message: err.message, stack: err.stack });
    process.exit(1);
  });
}

db.healthCheck = healthCheck;

module.exports = db;
