const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const isTest = process.env.NODE_ENV === 'test';
const required = [
  'DB_HOST',
  'DB_USER',
  'DB_NAME',
  'JWT_SECRET',
  'ADMIN_SECRET_KEY',
];

function requireStrongSecret(name, value) {
  if (isTest) return;
  if (!value || value.length < 32) {
    throw new Error(`${name} must be at least 32 characters long.`);
  }
}

function validateEnv() {
  if (isTest) return;

  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  requireStrongSecret('JWT_SECRET', process.env.JWT_SECRET);
  requireStrongSecret('ADMIN_SECRET_KEY', process.env.ADMIN_SECRET_KEY);
}

validateEnv();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5500',
  corsOrigins: (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5500')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  database: {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME,
    port: Number(process.env.DB_PORT || 3306),
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'test-only-secret-that-is-long-enough',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    refreshExpiresInDays: Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS || 30),
  },
  adminSecretKey: process.env.ADMIN_SECRET_KEY || 'test-only-admin-secret-that-is-long',
  uploadsDir: process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'),
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 50),
  storageProvider: process.env.STORAGE_PROVIDER || 'local',
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  lockout: {
    maxFailedAttempts: Number(process.env.MAX_FAILED_LOGIN_ATTEMPTS || 5),
    minutes: Number(process.env.ACCOUNT_LOCKOUT_MINUTES || 15),
  },
  rateLimit: {
    windowMinutes: Number(process.env.RATE_LIMIT_WINDOW_MINUTES || 15),
    maxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 300),
    authMaxRequests: Number(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS || 20),
  },
  mail: {
    provider: process.env.MAIL_PROVIDER || 'console',
    from: process.env.MAIL_FROM || 'EduVault <no-reply@eduvault.local>',
  },
};

module.exports = env;
