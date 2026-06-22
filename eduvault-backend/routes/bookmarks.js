const express = require('express');
const { param } = require('express-validator');
const db = require('../db');
const authenticateToken = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { AppError } = require('../utils/errors');

const router = express.Router();
const resourceIdParam = param('resourceId').isInt({ min: 1 }).toInt().withMessage('Valid resource id is required.');

router.use(authenticateToken);

router.post('/:resourceId', validate([resourceIdParam]), asyncHandler(async (req, res) => {
  const [resource] = await db.query(
    "SELECT id FROM resources WHERE id = ? AND (status = 'approved' OR uploader_id = ?)",
    [req.validated.resourceId, req.user.id]
  );
  if (resource.length === 0) {
    throw new AppError(404, 'Resource not found.', 'RESOURCE_NOT_FOUND');
  }

  await db.query('INSERT IGNORE INTO bookmarks (user_id, resource_id) VALUES (?, ?)', [
    req.user.id,
    req.validated.resourceId,
  ]);
  res.status(201).json({ message: 'Bookmarked successfully.' });
}));

router.delete('/:resourceId', validate([resourceIdParam]), asyncHandler(async (req, res) => {
  await db.query('DELETE FROM bookmarks WHERE user_id = ? AND resource_id = ?', [
    req.user.id,
    req.validated.resourceId,
  ]);
  res.json({ message: 'Bookmark removed.' });
}));

router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id, r.title, r.description, r.subject, r.topic,
            r.file_size, r.file_type, r.download_count, r.created_at,
            CONCAT(u.first_name, ' ', u.last_name) AS uploader_name,
            b.created_at AS bookmarked_at
     FROM bookmarks b
     JOIN resources r ON b.resource_id = r.id
     JOIN users u ON r.uploader_id = u.id
     WHERE b.user_id = ? AND (r.status = 'approved' OR r.uploader_id = ?)
     ORDER BY b.created_at DESC`,
    [req.user.id, req.user.id]
  );
  res.json({ bookmarks: rows });
}));

router.get('/check/:resourceId', validate([resourceIdParam]), asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    'SELECT id FROM bookmarks WHERE user_id = ? AND resource_id = ?',
    [req.user.id, req.validated.resourceId]
  );
  res.json({ bookmarked: rows.length > 0 });
}));

module.exports = router;
