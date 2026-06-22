const express = require('express');
const bcrypt = require('bcryptjs');
const { body } = require('express-validator');
const db = require('../db');
const env = require('../config/env');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/security');
const asyncHandler = require('../utils/asyncHandler');
const { AppError } = require('../utils/errors');
const logger = require('../utils/logger');
const { clean, cleanObject } = require('../utils/sanitize');
const mailService = require('../services/mailService');
const authService = require('../services/authService');

const router = express.Router();

const ROLL_REGEX = /^(\d{2}[iklfp]-\d{4}|[iklfp]\d{2}-\d{4})$/i;
const PHONE_REGEX = /^03\d{2}-\d{7}$/;
const ROLES = ['student', 'teacher'];

const registerRules = [
  body('first_name').isString().trim().isLength({ min: 1, max: 50 }).withMessage('First name is required.'),
  body('last_name').isString().trim().isLength({ min: 1, max: 50 }).withMessage('Last name is required.'),
  body('email').isEmail().normalizeEmail().isLength({ max: 100 }).withMessage('Valid email is required.'),
  body('password').isString().isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters.'),
  body('role').isIn(ROLES).withMessage('Role must be student or teacher.'),
  body('roll_number').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 20 }),
  body('department').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 100 }),
  body('phone').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 20 }),
];

const loginRules = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required.'),
  body('password').isString().isLength({ min: 1, max: 128 }).withMessage('Password is required.'),
];

function publicUser(user) {
  return {
    id: user.id,
    name: `${user.first_name} ${user.last_name}`,
    email: user.email,
    role: user.role,
    status: user.status,
  };
}

router.post('/register', authLimiter, validate(registerRules), asyncHandler(async (req, res) => {
  const input = cleanObject(req.validated, [
    'first_name',
    'last_name',
    'email',
    'role',
    'roll_number',
    'department',
    'phone',
  ]);

  if (!input.email.endsWith('@nu.edu.pk')) {
    throw new AppError(400, 'Only @nu.edu.pk university emails are permitted.', 'INVALID_EMAIL_DOMAIN');
  }

  if (input.role === 'student') {
    if (!input.roll_number) {
      throw new AppError(400, 'Roll number is required for students.', 'ROLL_REQUIRED');
    }
    if (!ROLL_REGEX.test(input.roll_number)) {
      throw new AppError(400, 'Invalid roll number format. Use formats like 24i-0027 or f22-1234.', 'ROLL_INVALID');
    }
  }

  if (input.role === 'teacher') {
    if (!input.department) {
      throw new AppError(400, 'Department is required for teachers.', 'DEPARTMENT_REQUIRED');
    }
    if (!input.phone) {
      throw new AppError(400, 'Phone number is required for teachers.', 'PHONE_REQUIRED');
    }
    if (!PHONE_REGEX.test(input.phone)) {
      throw new AppError(400, 'Phone number must be in format 03xx-xxxxxxx.', 'PHONE_INVALID');
    }
  }

  const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [input.email]);
  if (existing.length > 0) {
    throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
  }

  const hashedPassword = await bcrypt.hash(req.validated.password, 12);
  const status = input.role === 'teacher' ? 'pending' : 'active';
  const verificationToken = authService.randomToken();
  const verificationHash = authService.hashToken(verificationToken);

  const [result] = await db.query(
    `INSERT INTO users
      (first_name, last_name, email, password, role, roll_number, department, phone, status,
       email_verified, email_verification_token_hash, email_verification_expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
    [
      input.first_name,
      input.last_name,
      input.email,
      hashedPassword,
      input.role,
      input.role === 'student' ? input.roll_number : null,
      input.role === 'teacher' ? input.department : null,
      input.role === 'teacher' ? input.phone : null,
      status,
      verificationHash,
    ]
  );

  await mailService.sendVerificationEmail(
    { email: input.email },
    verificationToken,
    env.frontendUrl
  );

  logger.info('User registered', { userId: result.insertId, role: input.role, status });

  if (input.role === 'teacher') {
    return res.status(201).json({
      message: 'Teacher account submitted. Awaiting admin approval.',
      user: {
        id: result.insertId,
        name: `${input.first_name} ${input.last_name}`,
        email: input.email,
        role: input.role,
        status: 'pending',
      },
    });
  }

  const token = authService.signAccessToken({ id: result.insertId, email: input.email, role: input.role });
  const refreshToken = await authService.issueRefreshToken(result.insertId);

  return res.status(201).json({
    message: 'Account created successfully.',
    token,
    refreshToken,
    user: { id: result.insertId, name: `${input.first_name} ${input.last_name}`, email: input.email, role: input.role },
  });
}));

router.post('/login', authLimiter, validate(loginRules), asyncHandler(async (req, res) => {
  const email = clean(req.validated.email);
  const password = req.validated.password;

  if (!email.endsWith('@nu.edu.pk')) {
    throw new AppError(400, 'Only @nu.edu.pk university emails are permitted.', 'INVALID_EMAIL_DOMAIN');
  }

  const [rows] = await db.query('SELECT * FROM users WHERE email = ? AND role IN (?, ?)', [email, 'student', 'teacher']);
  if (rows.length === 0) {
    logger.warn('Failed login for unknown user', { email });
    throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const user = rows[0];
  if (authService.isLocked(user)) {
    logger.warn('Login blocked by account lockout', { userId: user.id, email });
    throw new AppError(423, 'Account temporarily locked after repeated failed logins. Please try again later.', 'ACCOUNT_LOCKED');
  }

  const isMatch = await authService.verifyPassword(user, password);
  if (!isMatch) {
    const locked = await authService.recordFailedLogin(user);
    logger.warn('Failed login', { userId: user.id, email, locked });
    throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (user.status === 'pending') {
    throw new AppError(403, 'Your account is pending admin approval. Please wait for a coordinator to verify your credentials.', 'ACCOUNT_PENDING');
  }
  if (user.status === 'rejected') {
    throw new AppError(403, 'Your account registration was rejected. Please contact the administrator.', 'ACCOUNT_REJECTED');
  }
  if (env.requireEmailVerification && !user.email_verified) {
    throw new AppError(403, 'Please verify your email before signing in.', 'EMAIL_NOT_VERIFIED');
  }

  await authService.resetFailedLogins(user.id);
  const token = authService.signAccessToken(user);
  const refreshToken = await authService.issueRefreshToken(user.id);

  res.json({
    message: 'Login successful.',
    token,
    refreshToken,
    user: publicUser(user),
  });
}));

router.post('/refresh', authLimiter, validate([
  body('refreshToken').isString().isLength({ min: 32, max: 256 }).withMessage('Refresh token is required.'),
]), asyncHandler(async (req, res) => {
  const refreshed = await authService.rotateRefreshToken(req.validated.refreshToken);
  if (!refreshed) {
    throw new AppError(401, 'Invalid refresh token.', 'REFRESH_INVALID');
  }
  res.json(refreshed);
}));

router.post('/logout', validate([
  body('refreshToken').optional({ nullable: true }).isString().isLength({ min: 32, max: 256 }),
]), asyncHandler(async (req, res) => {
  if (req.validated.refreshToken) {
    await authService.revokeRefreshToken(req.validated.refreshToken);
  }
  res.json({ message: 'Logged out successfully.' });
}));

router.post('/forgot-password', authLimiter, validate([
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required.'),
]), asyncHandler(async (req, res) => {
  const email = clean(req.validated.email);
  const [rows] = await db.query('SELECT id, email FROM users WHERE email = ?', [email]);

  if (rows.length > 0) {
    const token = authService.randomToken();
    await db.query(
      `UPDATE users
       SET reset_password_token_hash = ?, reset_password_expires_at = DATE_ADD(NOW(), INTERVAL 30 MINUTE)
       WHERE id = ?`,
      [authService.hashToken(token), rows[0].id]
    );
    await mailService.sendPasswordResetEmail(rows[0], token, env.frontendUrl);
    logger.info('Password reset requested', { userId: rows[0].id });
  }

  res.json({ message: 'If an account exists for that email, a reset link has been sent.' });
}));

router.post('/reset-password', authLimiter, validate([
  body('token').isString().isLength({ min: 32, max: 256 }).withMessage('Reset token is required.'),
  body('password').isString().isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters.'),
]), asyncHandler(async (req, res) => {
  const tokenHash = authService.hashToken(req.validated.token);
  const [rows] = await db.query(
    `SELECT id FROM users
     WHERE reset_password_token_hash = ? AND reset_password_expires_at > NOW()`,
    [tokenHash]
  );
  if (rows.length === 0) {
    throw new AppError(400, 'Invalid or expired reset token.', 'RESET_TOKEN_INVALID');
  }

  const hashedPassword = await bcrypt.hash(req.validated.password, 12);
  await db.query(
    `UPDATE users
     SET password = ?, reset_password_token_hash = NULL, reset_password_expires_at = NULL,
         failed_login_attempts = 0, locked_until = NULL
     WHERE id = ?`,
    [hashedPassword, rows[0].id]
  );
  logger.info('Password reset completed', { userId: rows[0].id });
  res.json({ message: 'Password reset successfully.' });
}));

router.post('/verify-email', authLimiter, validate([
  body('token').isString().isLength({ min: 32, max: 256 }).withMessage('Verification token is required.'),
]), asyncHandler(async (req, res) => {
  const tokenHash = authService.hashToken(req.validated.token);
  const [result] = await db.query(
    `UPDATE users
     SET email_verified = TRUE, email_verification_token_hash = NULL, email_verification_expires_at = NULL
     WHERE email_verification_token_hash = ? AND email_verification_expires_at > NOW()`,
    [tokenHash]
  );
  if (result.affectedRows === 0) {
    throw new AppError(400, 'Invalid or expired verification token.', 'VERIFY_TOKEN_INVALID');
  }
  res.json({ message: 'Email verified successfully.' });
}));

module.exports = router;
