const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const env = require('../config/env');

const allowedExtensions = new Set(['.pdf', '.doc', '.docx', '.ppt', '.pptx']);
const allowedMimeTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream',
]);

function ensureUploadDir() {
  if (!fs.existsSync(env.uploadsDir)) {
    fs.mkdirSync(env.uploadsDir, { recursive: true });
  }
}

function sanitizeFilename(filename) {
  const ext = path.extname(filename).toLowerCase();
  const basename = path.basename(filename, ext)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${basename}${ext}`;
}

function validateUploadFile(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!allowedExtensions.has(ext)) {
    throw new Error('Unsupported file type. Only PDF, DOC, DOCX, PPT, PPTX allowed.');
  }
  if (!allowedMimeTypes.has(file.mimetype)) {
    throw new Error('Unsupported MIME type for uploaded file.');
  }
}

function resolveUploadPath(storedName) {
  const safeName = path.basename(storedName);
  const resolved = path.resolve(env.uploadsDir, safeName);
  const uploadRoot = path.resolve(env.uploadsDir);
  if (!resolved.startsWith(uploadRoot + path.sep) && resolved !== uploadRoot) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

module.exports = {
  allowedExtensions,
  allowedMimeTypes,
  ensureUploadDir,
  sanitizeFilename,
  validateUploadFile,
  resolveUploadPath,
};
