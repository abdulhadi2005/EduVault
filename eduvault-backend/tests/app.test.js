process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-value-that-is-long-enough';
process.env.ADMIN_SECRET_KEY = 'test-admin-secret-value-that-is-long-enough';

jest.mock('../db', () => ({
  query: jest.fn(),
  healthCheck: jest.fn(),
}));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../server');
const db = require('../db');

describe('EduVault API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('GET /health reports database status', async () => {
    db.healthCheck.mockResolvedValue({ ok: true, latencyMs: 2 });

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database.ok).toBe(true);
  });

  test('POST /api/auth/login validates required fields before querying database', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: '' });

    expect(res.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('GET /api/resources requires authentication', async () => {
    const res = await request(app).get('/api/resources');

    expect(res.status).toBe(401);
    expect(res.body.message).toContain('Access denied');
  });

  test('admin resource rejection uses token subject, not request body subject', async () => {
    db.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    const token = jwt.sign(
      {
        id: 7,
        email: 'admin@nu.edu.pk',
        role: 'admin',
        assigned_subject: 'AI',
      },
      process.env.JWT_SECRET
    );

    const res = await request(app)
      .post('/api/admin/resources/55/reject')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Duplicate resource', subject: 'SE' });

    expect(res.status).toBe(200);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE resources SET status'),
      ['Duplicate resource', 55, 'AI']
    );
  });
});
