const express = require('express');
const bcrypt = require('bcryptjs');
const { body, param } = require('express-validator');
const db = require('../db');
const env = require('../config/env');
const authenticateToken = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/security');
const asyncHandler = require('../utils/asyncHandler');
const { AppError } = require('../utils/errors');
const logger = require('../utils/logger');
const { clean, cleanObject } = require('../utils/sanitize');
const authService = require('../services/authService');

const router = express.Router();
const idParam = param('id').isInt({ min: 1 }).toInt().withMessage('Valid id is required.');

const adminRegisterRules = [
  body('first_name').isString().trim().isLength({ min: 1, max: 50 }),
  body('last_name').isString().trim().isLength({ min: 1, max: 50 }),
  body('email').isEmail().normalizeEmail().isLength({ max: 100 }),
  body('password').isString().isLength({ min: 8, max: 128 }),
  body('assigned_subject').isString().trim().isLength({ min: 1, max: 50 }),
  body('secret_key').isString().isLength({ min: 1, max: 256 }),
];

const adminLoginRules = [
  body('email').isEmail().normalizeEmail(),
  body('password').isString().isLength({ min: 1, max: 128 }),
];

router.post('/register', authLimiter, validate(adminRegisterRules), asyncHandler(async (req, res) => {
  const input = cleanObject(req.validated, ['first_name', 'last_name', 'email', 'assigned_subject']);

  if (req.validated.secret_key !== env.adminSecretKey) {
    logger.warn('Invalid admin registration secret used', { email: input.email });
    throw new AppError(403, 'Invalid secret key.', 'ADMIN_SECRET_INVALID');
  }

  if (!input.email.endsWith('@nu.edu.pk')) {
    throw new AppError(400, 'Only @nu.edu.pk emails are permitted.', 'INVALID_EMAIL_DOMAIN');
  }

  const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [input.email]);
  if (existing.length > 0) {
    throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
  }

  const hashedPassword = await bcrypt.hash(req.validated.password, 12);
  const [result] = await db.query(
    `INSERT INTO users
     (first_name, last_name, email, password, role, status, assigned_subject, email_verified)
     VALUES (?, ?, ?, ?, 'admin', 'active', ?, TRUE)`,
    [input.first_name, input.last_name, input.email, hashedPassword, input.assigned_subject]
  );

  logger.info('Admin account created', { adminId: result.insertId, assignedSubject: input.assigned_subject });
  res.status(201).json({
    message: 'Admin account created successfully.',
    admin: {
      id: result.insertId,
      first_name: input.first_name,
      last_name: input.last_name,
      email: input.email,
      assigned_subject: input.assigned_subject,
    },
  });
}));

router.post('/login', authLimiter, validate(adminLoginRules), asyncHandler(async (req, res) => {
  const email = clean(req.validated.email);
  const [rows] = await db.query("SELECT * FROM users WHERE email = ? AND role = 'admin'", [email]);
  if (rows.length === 0) {
    logger.warn('Failed admin login for unknown user', { email });
    throw new AppError(401, 'Invalid credentials or not an admin account.', 'INVALID_CREDENTIALS');
  }

  const admin = rows[0];
  if (authService.isLocked(admin)) {
    logger.warn('Admin login blocked by account lockout', { adminId: admin.id, email });
    throw new AppError(423, 'Account temporarily locked after repeated failed logins. Please try again later.', 'ACCOUNT_LOCKED');
  }

  const isMatch = await authService.verifyPassword(admin, req.validated.password);
  if (!isMatch) {
    const locked = await authService.recordFailedLogin(admin);
    logger.warn('Failed admin login', { adminId: admin.id, email, locked });
    throw new AppError(401, 'Invalid credentials.', 'INVALID_CREDENTIALS');
  }

  await authService.resetFailedLogins(admin.id);
  const token = authService.signAccessToken(admin);
  const refreshToken = await authService.issueRefreshToken(admin.id);

  logger.info('Admin logged in', { adminId: admin.id, assignedSubject: admin.assigned_subject });
  res.json({
    message: 'Login successful.',
    token,
    refreshToken,
    admin: {
      id: admin.id,
      name: `${admin.first_name} ${admin.last_name}`,
      email: admin.email,
      assigned_subject: admin.assigned_subject,
    },
  });
}));

router.use(authenticateToken, requireAdmin);

router.get('/stats', asyncHandler(async (req, res) => {
  const subject = req.user.assigned_subject;
  const [[{ totalResources }]] = await db.query(
    "SELECT COUNT(*) AS totalResources FROM resources WHERE subject = ? AND status = 'approved'",
    [subject]
  );
  const [[{ pendingResources }]] = await db.query(
    "SELECT COUNT(*) AS pendingResources FROM resources WHERE subject = ? AND status = 'pending'",
    [subject]
  );
  const [[{ totalDownloads }]] = await db.query(
    'SELECT COALESCE(SUM(download_count), 0) AS totalDownloads FROM resources WHERE subject = ?',
    [subject]
  );
  const [[{ pendingTeachers }]] = await db.query(
    "SELECT COUNT(*) AS pendingTeachers FROM users WHERE role = 'teacher' AND status = 'pending'"
  );
  const [[{ totalStudents }]] = await db.query(
    "SELECT COUNT(*) AS totalStudents FROM users WHERE role = 'student' AND status = 'active'"
  );
  const [[{ totalTeachers }]] = await db.query(
    "SELECT COUNT(*) AS totalTeachers FROM users WHERE role = 'teacher' AND status = 'active'"
  );

  res.json({
    stats: {
      totalResources,
      pendingResources,
      totalDownloads,
      pendingTeachers,
      totalStudents,
      totalTeachers,
      assignedSubject: subject,
    },
  });
}));

router.get('/pending-resources', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id, r.title, r.description, r.subject, r.topic,
            r.file_name, r.file_path, r.file_size, r.file_type,
            r.created_at,
            CONCAT(u.first_name, ' ', u.last_name) AS uploader_name,
            u.email AS uploader_email, u.roll_number
     FROM resources r
     JOIN users u ON r.uploader_id = u.id
     WHERE r.status = 'pending' AND r.subject = ?
     ORDER BY r.created_at ASC`,
    [req.user.assigned_subject]
  );
  res.json({ resources: rows });
}));

router.post('/resources/:id/approve', validate([idParam]), asyncHandler(async (req, res) => {
  const [result] = await db.query(
    "UPDATE resources SET status = 'approved', rejection_reason = NULL WHERE id = ? AND subject = ?",
    [req.validated.id, req.user.assigned_subject]
  );

  if (result.affectedRows === 0) {
    throw new AppError(404, 'No matching resource found for your subject.', 'RESOURCE_NOT_FOUND');
  }

  logger.info('Resource approved', {
    adminId: req.user.id,
    resourceId: req.validated.id,
    subject: req.user.assigned_subject,
  });
  res.json({ message: 'Resource approved successfully.' });
}));

router.post('/resources/:id/reject', validate([
  idParam,
  body('reason').isString().trim().isLength({ min: 1, max: 1000 }).withMessage('Rejection reason is required.'),
]), asyncHandler(async (req, res) => {
  const reason = clean(req.validated.reason);
  const [result] = await db.query(
    "UPDATE resources SET status = 'rejected', rejection_reason = ? WHERE id = ? AND subject = ?",
    [reason, req.validated.id, req.user.assigned_subject]
  );

  if (result.affectedRows === 0) {
    throw new AppError(404, 'No matching resource found for your subject.', 'RESOURCE_NOT_FOUND');
  }

  logger.info('Resource rejected', {
    adminId: req.user.id,
    resourceId: req.validated.id,
    subject: req.user.assigned_subject,
  });
  res.json({ message: 'Resource rejected.' });
}));

router.get('/pending-teachers', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT id, first_name, last_name, email, phone, department, created_at
     FROM users
     WHERE role = 'teacher' AND status = 'pending'
     ORDER BY created_at ASC`
  );
  res.json({ teachers: rows });
}));

router.post('/teachers/:id/approve', validate([idParam]), asyncHandler(async (req, res) => {
  const [result] = await db.query(
    "UPDATE users SET status = 'active' WHERE id = ? AND role = 'teacher'",
    [req.validated.id]
  );

  if (result.affectedRows === 0) {
    throw new AppError(404, 'Teacher account not found.', 'TEACHER_NOT_FOUND');
  }

  logger.info('Teacher approved', { adminId: req.user.id, teacherId: req.validated.id });
  res.json({ message: 'Teacher account approved.' });
}));

router.post('/teachers/:id/reject', validate([idParam]), asyncHandler(async (req, res) => {
  const [result] = await db.query(
    "UPDATE users SET status = 'rejected' WHERE id = ? AND role = 'teacher'",
    [req.validated.id]
  );

  if (result.affectedRows === 0) {
    throw new AppError(404, 'Teacher account not found.', 'TEACHER_NOT_FOUND');
  }

  logger.info('Teacher rejected', { adminId: req.user.id, teacherId: req.validated.id });
  res.json({ message: 'Teacher account rejected.' });
}));

module.exports = router;
