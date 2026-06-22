const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const db = require('../db');

function signAccessToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      assigned_subject: user.assigned_subject,
    },
    env.jwt.secret,
    { expiresIn: env.jwt.expiresIn }
  );
}

function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function issueRefreshToken(userId) {
  const token = randomToken();
  const tokenHash = hashToken(token);
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
    [userId, tokenHash, env.jwt.refreshExpiresInDays]
  );
  return token;
}

async function revokeRefreshToken(token) {
  if (!token) return;
  await db.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ? AND revoked_at IS NULL',
    [hashToken(token)]
  );
}

async function rotateRefreshToken(token) {
  const tokenHash = hashToken(token);
  const [rows] = await db.query(
    `SELECT rt.id, rt.user_id, u.email, u.role, u.assigned_subject, u.status
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = ? AND rt.revoked_at IS NULL AND rt.expires_at > NOW()`,
    [tokenHash]
  );
  if (rows.length === 0) return null;

  const user = rows[0];
  await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?', [user.id]);
  const refreshToken = await issueRefreshToken(user.user_id);
  const tokenOut = signAccessToken({
    id: user.user_id,
    email: user.email,
    role: user.role,
    assigned_subject: user.assigned_subject,
  });

  return { token: tokenOut, refreshToken };
}

function isLocked(user) {
  return user.locked_until && new Date(user.locked_until).getTime() > Date.now();
}

async function recordFailedLogin(user) {
  const attempts = Number(user.failed_login_attempts || 0) + 1;
  if (attempts >= env.lockout.maxFailedAttempts) {
    await db.query(
      `UPDATE users
       SET failed_login_attempts = ?, locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)
       WHERE id = ?`,
      [attempts, env.lockout.minutes, user.id]
    );
    return true;
  }

  await db.query('UPDATE users SET failed_login_attempts = ? WHERE id = ?', [attempts, user.id]);
  return false;
}

async function resetFailedLogins(userId) {
  await db.query(
    'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?',
    [userId]
  );
}

async function verifyPassword(user, password) {
  return bcrypt.compare(password, user.password);
}

module.exports = {
  signAccessToken,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
  randomToken,
  hashToken,
  isLocked,
  recordFailedLogin,
  resetFailedLogins,
  verifyPassword,
};
