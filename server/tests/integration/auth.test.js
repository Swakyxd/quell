const { describe, it, before, after, afterEach, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const { signToken } = require('../../src/services/authService');
const { startDb, clearDb, stopDb } = require('../helpers/db');

before(startDb);
afterEach(clearDb);
after(stopDb);

const alice = { name: 'Alice', email: 'Alice@Example.com', password: 'password123' };
const register = (body = alice) => request(app).post('/api/auth/register').send(body);

describe('POST /api/auth/register', () => {
  it('creates a responder and never returns the password hash', async () => {
    const res = await register();
    assert.equal(res.status, 201);
    assert.equal(typeof res.body.data.token, 'string');
    assert.equal(res.body.data.user.email, 'alice@example.com');
    assert.equal(res.body.data.user.role, 'responder');
    assert.equal(res.body.data.user.passwordHash, undefined);

    const saved = await User.findOne({ email: 'alice@example.com' }).select('+passwordHash');
    assert.notEqual(saved.passwordHash, alice.password);
  });

  it('ignores a role sent by the client', async () => {
    const res = await register({ ...alice, role: 'admin' });
    assert.equal(res.body.data.user.role, 'responder');
  });

  it('returns 400 with field errors for bad input', async () => {
    const res = await register({ email: 'nope', password: '1' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(res.body.error.details.map((d) => d.field).sort(), [
      'email',
      'name',
      'password',
    ]);
  });

  it('returns 409 for a duplicate email', async () => {
    await register();
    const res = await register();
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'DUPLICATE');
  });

  it('returns 400 for malformed JSON instead of 500', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(() => register());

  it('returns a token for correct credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'password123' });
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.data.token, 'string');
  });

  it('returns the same 401 for a wrong password and an unknown email', async () => {
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'wrongpass' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'x@y.com', password: 'whatever1' });
    assert.equal(wrong.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
  });
});

describe('login rate limit (Code0 security review, finding 3)', () => {
  it('blocks the 11th failed attempt for an email, but not other emails', async () => {
    const attempt = (email) =>
      request(app).post('/api/auth/login').send({ email, password: 'wrong-password' });
    for (let i = 0; i < 10; i++) assert.equal((await attempt('victim@x.com')).status, 401);
    const blocked = await attempt('victim@x.com');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
    assert.equal((await attempt('someone-else@x.com')).status, 401);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user with a valid token', async () => {
    const { body } = await register();
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${body.data.token}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.email, 'alice@example.com');
  });

  it('returns 401 without a token or with a bad one', async () => {
    assert.equal((await request(app).get('/api/auth/me')).status, 401);
    const bad = await request(app).get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt');
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'UNAUTHENTICATED');
  });

  it('returns 401 when the token belongs to a deleted user', async () => {
    const user = await User.create({ name: 'Ghost', email: 'g@x.com', passwordHash: 'x' });
    const token = signToken(user);
    await user.deleteOne();
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 401);
  });
});

describe('fallbacks', () => {
  it('GET /api/health is public', async () => {
    assert.equal((await request(app).get('/api/health')).body.data.status, 'ok');
  });

  it('unknown routes return 404 in the standard error shape', async () => {
    const res = await request(app).get('/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});
