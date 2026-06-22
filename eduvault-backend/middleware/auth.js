const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AppError } = require('../utils/errors');

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return next(new AppError(401, 'Access denied. Please log in.', 'AUTH_REQUIRED'));
  }

  try {
    req.user = jwt.verify(token, env.jwt.secret);
    return next();
  } catch (err) {
    return next(new AppError(403, 'Session expired. Please log in again.', 'TOKEN_INVALID'));
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(403, 'Access denied.', 'FORBIDDEN'));
    }
    return next();
  };
}

function requireAdmin(req, res, next) {
  return requireRole('admin')(req, res, next);
}

module.exports = authenticateToken;
module.exports.authenticateToken = authenticateToken;
module.exports.requireRole = requireRole;
module.exports.requireAdmin = requireAdmin;
