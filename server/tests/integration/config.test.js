const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const ApiKey = require('../../src/models/ApiKey');
const Shift = require('../../src/models/Shift');
const { hashKey } = require('../../src/services/serviceService');
const { currentFor } = require('../../src/services/oncallService');
const { startDb, clearDb, stopDb } = require('../helpers/db');
const { makeUser } = require('../helpers/users');

before(startDb);
afterEach(clearDb);
after(stopDb);

let admin, responder, api;
beforeEach(async () => {
  admin = await makeUser('admin');
  responder = await makeUser('responder');
  api = {
    get: (url, who = admin) => request(app).get(url).set(who.auth),
    post: (url, body, who = admin) => request(app).post(url).set(who.auth).send(body),
    patch: (url, body, who = admin) => request(app).patch(url).set(who.auth).send(body),
    put: (url, body, who = admin) => request(app).put(url).set(who.auth).send(body),
    del: (url, who = admin) => request(app).delete(url).set(who.auth),
  };
});

const createService = async (body = { name: 'payments-api' }) =>
  (await api.post('/api/services', body)).body.data;

describe('services', () => {
  it('admin creates, reads, updates and deletes a service', async () => {
    const created = await api.post('/api/services', {
      name: 'payments-api',
      description: 'Card payments',
    });
    assert.equal(created.status, 201);
    const id = created.body.data._id;

    assert.equal((await api.get(`/api/services/${id}`, responder)).body.data.name, 'payments-api');
    assert.equal((await api.get('/api/services', responder)).body.data.length, 1);
    assert.equal(
      (await api.patch(`/api/services/${id}`, { reopenWindowMinutes: 5 })).body.data
        .reopenWindowMinutes,
      5,
    );
    assert.equal((await api.del(`/api/services/${id}`)).status, 204);
    assert.equal((await api.get(`/api/services/${id}`)).status, 404);
  });

  it('responder gets 403 on write routes', async () => {
    assert.equal((await api.post('/api/services', { name: 'x' }, responder)).status, 403);
    const s = await createService();
    assert.equal((await api.patch(`/api/services/${s._id}`, { name: 'y' }, responder)).status, 403);
    assert.equal((await api.del(`/api/services/${s._id}`, responder)).status, 403);
  });

  it('returns 401 without a token', async () => {
    assert.equal((await request(app).get('/api/services')).status, 401);
  });

  it('returns 400 INVALID_ID for a malformed id, not 500', async () => {
    const res = await api.get('/api/services/not-an-id');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_ID');
  });

  it('rejects a duplicate name with 409 and an unknown policy with 400', async () => {
    await createService();
    assert.equal((await api.post('/api/services', { name: 'payments-api' })).status, 409);
    const res = await api.post('/api/services', {
      name: 'other',
      escalationPolicy: '0123456789abcdef01234567',
    });
    assert.equal(res.status, 400);
  });

  it('rejects an empty PATCH', async () => {
    const s = await createService();
    assert.equal((await api.patch(`/api/services/${s._id}`, {})).status, 400);
  });
});

describe('API keys', () => {
  it('returns the full key once and stores only its SHA-256 hash', async () => {
    const s = await createService();
    const res = await api.post(`/api/services/${s._id}/api-keys`, { name: 'prod' });
    assert.equal(res.status, 201);
    const { key, apiKey } = res.body.data;
    assert.match(key, /^qk_/);
    assert.equal(apiKey.prefix, key.slice(0, 8));
    assert.equal(apiKey.keyHash, undefined);

    const stored = await ApiKey.findById(apiKey._id).select('+keyHash');
    assert.equal(stored.keyHash, hashKey(key));
    assert.ok(!JSON.stringify(stored.toObject()).includes(key), 'full key must not be stored');

    const listed = await api.get(`/api/services/${s._id}/api-keys`);
    assert.ok(!JSON.stringify(listed.body).includes(key), 'list must not return the full key');
  });

  it('revokes a key once, then 404s', async () => {
    const s = await createService();
    const { apiKey } = (await api.post(`/api/services/${s._id}/api-keys`, { name: 'k' })).body.data;
    assert.equal((await api.del(`/api/api-keys/${apiKey._id}`, responder)).status, 403);
    assert.equal((await api.del(`/api/api-keys/${apiKey._id}`)).status, 204);
    assert.ok((await ApiKey.findById(apiKey._id)).revokedAt);
    assert.equal((await api.del(`/api/api-keys/${apiKey._id}`)).status, 404);
  });
});

describe('escalation policies', () => {
  it('creates and replaces a policy', async () => {
    const steps = [
      { user: responder.user.id, waitMinutes: 5 },
      { user: admin.user.id, waitMinutes: 10 },
    ];
    const created = await api.post('/api/escalation-policies', {
      name: 'default',
      steps,
      repeatCount: 1,
    });
    assert.equal(created.status, 201);
    const replaced = await api.put(`/api/escalation-policies/${created.body.data._id}`, {
      name: 'default',
      steps: [steps[1]],
    });
    assert.equal(replaced.body.data.steps.length, 1);
    assert.equal(replaced.body.data.repeatCount, 0, 'PUT resets omitted fields');
  });

  it('rejects no steps, bad waitMinutes and unknown users with 400', async () => {
    const bad = [
      { name: 'p', steps: [] },
      { name: 'p', steps: [{ user: responder.user.id, waitMinutes: 0 }] },
      { name: 'p', steps: [{ user: '0123456789abcdef01234567', waitMinutes: 5 }] },
    ];
    for (const body of bad)
      assert.equal((await api.post('/api/escalation-policies', body)).status, 400);
  });

  it('is admin-only', async () => {
    assert.equal((await api.get('/api/escalation-policies', responder)).status, 403);
  });
});

describe('shifts and on-call', () => {
  const at = (h) => new Date(Date.UTC(2026, 11, 17, h));

  it('creates shifts, rejects overlaps, allows touching ends', async () => {
    const s = await createService();
    const shift = (from, to) =>
      api.post(`/api/services/${s._id}/shifts`, {
        user: responder.user.id,
        startsAt: at(from),
        endsAt: at(to),
      });

    assert.equal((await shift(9, 17)).status, 201);
    const overlap = await shift(16, 20);
    assert.equal(overlap.status, 409);
    assert.equal(overlap.body.error.code, 'SHIFT_OVERLAP');
    assert.equal((await shift(10, 12)).status, 409, 'fully inside');
    assert.equal((await shift(8, 18)).status, 409, 'fully around');
    assert.equal((await shift(17, 23)).status, 201, 'starts exactly when the other ends');
    assert.equal((await shift(5, 4)).status, 400, 'ends before it starts');
  });

  it('lists and deletes shifts', async () => {
    const s = await createService();
    const created = await api.post(`/api/services/${s._id}/shifts`, {
      user: responder.user.id,
      startsAt: at(9),
      endsAt: at(17),
    });
    const list = await api.get(`/api/services/${s._id}/shifts`, responder);
    assert.equal(list.body.data[0].user.name, responder.user.name);
    assert.equal(
      (await api.del(`/api/services/${s._id}/shifts/${created.body.data._id}`)).status,
      204,
    );
    assert.equal(await Shift.countDocuments(), 0);
  });

  it('currentFor: shift user, else policy first step, else nobody', async () => {
    const policy = (
      await api.post('/api/escalation-policies', {
        name: 'p',
        steps: [{ user: admin.user.id, waitMinutes: 5 }],
      })
    ).body.data;
    const s = await createService({ name: 'svc', escalationPolicy: policy._id });
    await api.post(`/api/services/${s._id}/shifts`, {
      user: responder.user.id,
      startsAt: at(9),
      endsAt: at(17),
    });

    assert.equal((await currentFor(s._id, at(9))).source, 'shift', 'start is inclusive');
    assert.equal((await currentFor(s._id, at(12))).user.name, responder.user.name);
    const after = await currentFor(s._id, at(17));
    assert.equal(after.source, 'policy', 'end is exclusive');
    assert.equal(after.user.name, admin.user.name);

    const bare = await createService({ name: 'bare' });
    assert.deepEqual(await currentFor(bare._id, at(12)), { user: null, source: 'none' });
  });

  it('GET /api/oncall/current validates the service query', async () => {
    assert.equal((await api.get('/api/oncall/current', responder)).status, 400);
    const s = await createService();
    const res = await api.get(`/api/oncall/current?service=${s._id}`, responder);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.source, 'none');
  });
});
