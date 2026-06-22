# EduVault Security Notes

Implemented hardening:

- Helmet security headers.
- CORS allow-list using `CORS_ORIGINS`.
- Global and auth-specific rate limits.
- Centralized JWT verification and admin role checks.
- Account lockout after repeated failed logins.
- Structured security/admin action logging with Winston.
- Input validation using `express-validator`.
- HTML sanitization for user-provided strings.
- Parameterized SQL queries.
- Upload extension, MIME, size, filename, and path traversal checks.
- Token-based email verification and password reset architecture.

Operational requirements:

- Keep secrets out of source control.
- Set `REQUIRE_EMAIL_VERIFICATION=true` only after the frontend verification screens are ready.
- Store uploaded files on persistent storage in production.
- Review `logs/error.log` and `logs/combined.log` for failed login and moderation events.
- Use HTTPS in every deployed environment.
