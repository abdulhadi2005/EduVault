const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { body, param, query } = require('express-validator');
const db = require('../db');
const env = require('../config/env');
const authenticateToken = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { AppError } = require('../utils/errors');
const logger = require('../utils/logger');
const { cleanObject } = require('../utils/sanitize');
const { getStorage } = require('../storage');

const router = express.Router();
const storageProvider = getStorage();
storageProvider.ensureUploadDir();

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, env.uploadsDir),
  filename: (req, file, cb) => cb(null, storageProvider.sanitizeFilename(file.originalname)),
});

const upload = multer({
  storage: diskStorage,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    try {
      storageProvider.validateUploadFile(file);
      cb(null, true);
    } catch (err) {
      cb(err);
    }
  },
});

function uploadSingle(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) return next(new AppError(400, err.message, 'UPLOAD_INVALID'));
    return next();
  });
}

const idParam = param('id').isInt({ min: 1 }).toInt().withMessage('Valid resource id is required.');

router.post(
  '/upload',
  authenticateToken,
  uploadSingle,
  validate([
    body('title').isString().trim().isLength({ min: 1, max: 200 }).withMessage('Title is required.'),
    body('description').isString().trim().isLength({ min: 1, max: 5000 }).withMessage('Description is required.'),
    body('subject').isString().trim().isLength({ min: 1, max: 50 }).withMessage('Subject is required.'),
    body('topic').isString().trim().isLength({ min: 1, max: 100 }).withMessage('Topic is required.'),
  ]),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'Please select a file to upload.', 'FILE_REQUIRED');
    }

    const input = cleanObject(req.validated, ['title', 'description', 'subject', 'topic']);
    const uploaderId = req.user.id;
    const ext = path.extname(req.file.originalname).toUpperCase().replace('.', '');
    const fileSizeMB = `${(req.file.size / (1024 * 1024)).toFixed(2)} MB`;

    const [userRows] = await db.query('SELECT role FROM users WHERE id = ?', [uploaderId]);
    if (userRows.length === 0) {
      fs.unlink(req.file.path, () => {});
      throw new AppError(401, 'Uploader account no longer exists.', 'USER_NOT_FOUND');
    }

    const resourceStatus = userRows[0].role === 'teacher' ? 'approved' : 'pending';

    const [result] = await db.query(
      `INSERT INTO resources
       (title, description, subject, topic, file_name, file_path, file_size, file_type, uploader_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.title,
        input.description,
        input.subject,
        input.topic,
        req.file.originalname,
        req.file.filename,
        fileSizeMB,
        ext,
        uploaderId,
        resourceStatus,
      ]
    );

    logger.info('Resource uploaded', {
      resourceId: result.insertId,
      uploaderId,
      status: resourceStatus,
      subject: input.subject,
    });

    res.status(201).json({
      message: 'Resource uploaded successfully.',
      resource: {
        id: result.insertId,
        title: input.title,
        subject: input.subject,
        topic: input.topic,
        file_type: ext,
        file_size: fileSizeMB,
      },
    });
  })
);

router.get(
  '/',
  authenticateToken,
  validate([
    query('subject').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 50 }),
    query('search').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 100 }),
    query('page').optional({ nullable: true, checkFalsy: true }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ nullable: true, checkFalsy: true }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  asyncHandler(async (req, res) => {
    const filters = cleanObject(req.validated, ['subject', 'search']);
    const page = filters.page || 1;
    const limit = filters.limit || 50;
    const offset = (page - 1) * limit;

    const where = ['(r.status = ? OR r.uploader_id = ?)'];
    const params = ['approved', req.user.id];

    if (filters.subject) {
      where.push('r.subject = ?');
      params.push(filters.subject);
    }

    if (filters.search) {
      where.push('(LOWER(r.title) LIKE ? OR LOWER(r.description) LIKE ? OR LOWER(r.topic) LIKE ?)');
      const like = `%${filters.search.toLowerCase()}%`;
      params.push(like, like, like);
    }

    const whereSql = where.join(' AND ');
    const [rows] = await db.query(
      `SELECT r.id, r.title, r.description, r.subject, r.topic,
              r.file_size, r.file_type, r.download_count, r.created_at,
              r.status, r.rejection_reason,
              CONCAT(u.first_name, ' ', u.last_name) AS uploader_name,
              r.uploader_id,
              COALESCE(ROUND(AVG(rt.rating), 1), 0) AS avg_rating,
              COUNT(rt.id) AS total_ratings
       FROM resources r
       JOIN users u ON r.uploader_id = u.id
       LEFT JOIN ratings rt ON rt.resource_id = r.id
       WHERE ${whereSql}
       GROUP BY r.id
       ORDER BY
         CASE WHEN ? IS NOT NULL AND LOWER(r.title) LIKE ? THEN 0 ELSE 1 END,
         r.created_at DESC
       LIMIT ? OFFSET ?`,
      [
        ...params,
        filters.search || null,
        filters.search ? `${filters.search.toLowerCase()}%` : '',
        limit,
        offset,
      ]
    );

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM resources r
       WHERE ${whereSql}`,
      params
    );

    res.json({
      resources: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  })
);

router.get('/:id', authenticateToken, validate([idParam]), asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.*, CONCAT(u.first_name, ' ', u.last_name) AS uploader_name, u.email AS uploader_email
     FROM resources r
     JOIN users u ON r.uploader_id = u.id
     WHERE r.id = ?`,
    [req.validated.id]
  );
  if (rows.length === 0) {
    throw new AppError(404, 'Resource not found.', 'RESOURCE_NOT_FOUND');
  }
  res.json({ resource: rows[0] });
}));

router.get('/:id/download', authenticateToken, validate([idParam]), asyncHandler(async (req, res) => {
  const [rows] = await db.query('SELECT * FROM resources WHERE id = ?', [req.validated.id]);
  if (rows.length === 0) {
    throw new AppError(404, 'Resource not found.', 'RESOURCE_NOT_FOUND');
  }

  const resource = rows[0];
  const canDownload = resource.status === 'approved'
    || resource.uploader_id === req.user.id
    || req.user.role === 'admin';
  if (!canDownload) {
    throw new AppError(403, 'This resource is not available for download.', 'RESOURCE_NOT_APPROVED');
  }

  const filePath = storageProvider.resolveUploadPath(resource.file_path);
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'File no longer exists on the server.', 'FILE_NOT_FOUND');
  }

  await db.query('INSERT INTO download_logs (resource_id, user_id) VALUES (?, ?)', [resource.id, req.user.id]);
  await db.query('UPDATE resources SET download_count = download_count + 1 WHERE id = ?', [resource.id]);

  logger.info('Resource downloaded', { resourceId: resource.id, userId: req.user.id });
  res.download(filePath, resource.file_name);
}));

module.exports = router;
