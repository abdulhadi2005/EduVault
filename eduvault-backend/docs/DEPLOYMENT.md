# EduVault Deployment Guide

## Required setup

1. Copy `.env.example` to `.env`.
2. Set strong `JWT_SECRET` and `ADMIN_SECRET_KEY` values.
3. Create a MySQL 8 database and run `schema.sql` for new installs.
4. For existing installs, back up the database and run `migrations/001_production_readiness.sql` once.
5. Start the API with `npm start`.

## Render or Railway

- Build command: `npm ci`
- Start command: `npm start`
- Health check path: `/health`
- Persistent disk: mount to the directory configured by `UPLOADS_DIR`
- Environment variables: use the keys in `.env.example`

## Ubuntu VPS

```bash
sudo apt update
sudo apt install -y nodejs npm mysql-server
npm ci --omit=dev
cp .env.example .env
npm start
```

For production, run the API behind Nginx and a process manager such as systemd or PM2. Ensure HTTPS is terminated at the proxy.

## Docker

```bash
docker compose up --build
```

The API listens on `http://localhost:5000`; MySQL data, uploads, and logs are stored in Docker volumes.
