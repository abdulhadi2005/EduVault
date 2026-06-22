const express = require('express');
const { body, param } = require('express-validator');
const db = require('../db');
const authenticateToken = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { AppError } = require('../utils/errors');

const router = express.Router();
const resourceIdParam = param('resourceId').isInt({ min: 1 }).toInt().withMessage('Valid resource id is required.');

router.use(authenticateToken);

router.post('/:resourceId', validate([
  resourceIdParam,
  body('rating').isInt({ min: 1, max: 5 }).toInt().withMessage('Rating must be between 1 and 5.'),
]), asyncHandler(async (req, res) => {
  const [resource] = await db.query(
    "SELECT id FROM resources WHERE id = ? AND status = 'approved'",
    [req.validated.resourceId]
  );
  if (resource.length === 0) {
    throw new AppError(404, 'Resource not found.', 'RESOURCE_NOT_FOUND');
  }

  await db.query(
    `INSERT INTO ratings (user_id, resource_id, rating)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE rating = VALUES(rating), updated_at = CURRENT_TIMESTAMP`,
    [req.user.id, req.validated.resourceId, req.validated.rating]
  );

  const [[{ avg_rating, total_ratings }]] = await db.query(
    'SELECT ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS total_ratings FROM ratings WHERE resource_id = ?',
    [req.validated.resourceId]
  );

  res.json({ message: 'Rating submitted.', avg_rating, total_ratings });
}));

router.get('/:resourceId', validate([resourceIdParam]), asyncHandler(async (req, res) => {
  const [[{ avg_rating, total_ratings }]] = await db.query(
    'SELECT ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS total_ratings FROM ratings WHERE resource_id = ?',
    [req.validated.resourceId]
  );

  const [userRating] = await db.query(
    'SELECT rating FROM ratings WHERE user_id = ? AND resource_id = ?',
    [req.user.id, req.validated.resourceId]
  );

  res.json({
    avg_rating: avg_rating || 0,
    total_ratings,
    user_rating: userRating.length > 0 ? userRating[0].rating : null,
  });
}));

module.exports = router;
