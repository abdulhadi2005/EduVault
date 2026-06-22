const multer = require('multer');
const logger = require('../utils/logger');

function notFound(req, res) {
  res.status(404).json({ message: 'Route not found.' });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const statusCode = err.statusCode || (err instanceof multer.MulterError ? 400 : 500);
  const message = statusCode >= 500 ? 'Something went wrong.' : err.message;

  logger.error('Request failed', {
    message: err.message,
    stack: err.stack,
    statusCode,
    method: req.method,
    path: req.originalUrl,
    userId: req.user && req.user.id,
  });

  return res.status(statusCode).json({
    message,
    code: err.code || 'ERROR',
  });
}

module.exports = { notFound, errorHandler };
