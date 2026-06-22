const logger = require('../utils/logger');

async function sendMail({ to, subject, text }) {
  logger.info('Mail queued', { to, subject });

  if ((process.env.MAIL_PROVIDER || 'console') === 'console') {
    logger.info('Console mail body', { to, subject, text });
    return { provider: 'console' };
  }

  throw new Error('Configured mail provider is not implemented yet.');
}

async function sendVerificationEmail(user, token, frontendUrl) {
  const link = `${frontendUrl}/verify-email.html?token=${encodeURIComponent(token)}`;
  return sendMail({
    to: user.email,
    subject: 'Verify your EduVault account',
    text: `Verify your EduVault account using this link: ${link}`,
  });
}

async function sendPasswordResetEmail(user, token, frontendUrl) {
  const link = `${frontendUrl}/reset-password.html?token=${encodeURIComponent(token)}`;
  return sendMail({
    to: user.email,
    subject: 'Reset your EduVault password',
    text: `Reset your EduVault password using this link: ${link}`,
  });
}

module.exports = { sendMail, sendVerificationEmail, sendPasswordResetEmail };
