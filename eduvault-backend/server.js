const express = require('express');
const path = require('path');
const env = require('./config/env');
const db = require('./db');
const logger = require('./utils/logger');
const { applySecurity, authLimiter } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { resolveUploadPath } = require('./storage/localStorage');

const app = express();

applySecurity(app);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.use('/uploads', express.static(env.uploadsDir, {
  dotfiles: 'deny',
  index: false,
  maxAge: env.nodeEnv === 'production' ? '1d' : 0,
  setHeaders(res, filePath) {
    resolveUploadPath(path.basename(filePath));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
  },
}));

app.get('/', (req, res) => {
  res.json({ message: 'EduVault API is running.', version: '2.0.0' });
});

app.get('/health', async (req, res) => {
  try {
    const database = await db.healthCheck();
    res.json({
      status: 'ok',
      database,
      uptime: process.uptime(),
      environment: env.nodeEnv,
    });
  } catch (err) {
    logger.error('Health check failed', { message: err.message });
    res.status(503).json({
      status: 'degraded',
      database: { ok: false },
      uptime: process.uptime(),
      environment: env.nodeEnv,
    });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/resources', require('./routes/resources'));
app.use('/api/bookmarks', require('./routes/bookmarks'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/ratings', require('./routes/ratings'));

app.use(notFound);
app.use(errorHandler);

if (require.main === module) {
  app.listen(env.port, () => {
    logger.info(`EduVault server running on port ${env.port}`);
    logger.info('Routes registered: auth | resources | bookmarks | admin | ratings | health');
  });
}

module.exports = app;
