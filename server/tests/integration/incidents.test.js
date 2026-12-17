const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const Incident = require('../../src/models/Incident');
const Service = require('../../src/models/Service');
const EscalationPolicy = require('../../src/models/EscalationPolicy');
const { ingest } = require('../../src/services/alertService');
const { startDb, clearDb, stopDb } = require('../helpers/db');
const { makeUser } = require('../helpers/users');

before(startDb);
afterEach(clearDb);
after(stopDb);

let admin, assignee, other, service, incident;
beforeEach(async () => {
  admin = await makeUser('admin');
  assignee = await makeUser('responder', 'Assignee');
  other = await makeUser('responder', 'Other');
  const policy = await EscalationPolicy.create({
    name: 'p',
    steps: [{ user: assignee.user.id, waitMinutes: 5 }],
  });
  service = await Service.create({ name: 'payments-api', escalationPolicy: policy.id });
  ({ incident } = await ingest({ serviceId: service.id, title: 'CPU high', severity: 'high' }));
});

const post = (url, who, body) => request(app).post(url).set(who.auth).send(body);
const get = (url, who = admin) => request(app).get(url).set(who.auth);

describe('acknowledge', () => {
  it('assignee acknowledges: status changes, escalation stops, timeline records who', async () => {
    const res = await post(`/api/incidents/${incident.id}/acknowledge`, assignee);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'acknowledged');
    assert.equal(res.body.data.nextEscalationAt, null);
    assert.equal(res.body.data.acknowledgedBy, assignee.user.id);

    const { timeline } = (await get(`/api/incidents/${incident.id}`)).body.data;
    const ack = timeline.find((e) => e.type === 'acknowledged');
    assert.equal(ack.actor.name, 'Assignee');
  });

  it('another responder gets 403; an admin is allowed', async () => {
    assert.equal((await post(`/api/incidents/${incident.id}/acknowledge`, other)).status, 403);
    assert.equal((await post(`/api/incidents/${incident.id}/acknowledge`, admin)).status, 200);
  });

  it('acknowledging twice returns 409 INVALID_TRANSITION', async () => {
    await post(`/api/incidents/${incident.id}/acknowledge`, assignee);
    const res = await post(`/api/incidents/${incident.id}/acknowledge`, assignee);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'INVALID_TRANSITION');
  });
});

describe('resolve', () => {
  it('any responder resolves; the incident closes', async () => {
    const res = await post(`/api/incidents/${incident.id}/resolve`, other);
    assert.equal(res.status, 200);
    const saved = await Incident.findById(incident.id);
    assert.equal(saved.status, 'resolved');
    assert.equal(saved.isOpen, false);
    assert.ok(saved.resolvedAt);
  });

  it('acknowledging or resolving a resolved incident returns 409', async () => {
    await post(`/api/incidents/${incident.id}/resolve`, admin);
    assert.equal((await post(`/api/incidents/${incident.id}/resolve`, admin)).status, 409);
    assert.equal((await post(`/api/incidents/${incident.id}/acknowledge`, admin)).status, 409);
  });

  it('two simultaneous resolves: exactly one succeeds', async () => {
    const results = await Promise.all([
      post(`/api/incidents/${incident.id}/resolve`, admin),
      post(`/api/incidents/${incident.id}/resolve`, other),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });
});

describe('notes, detail and errors', () => {
  it('adds a note, rejects an empty one', async () => {
    assert.equal(
      (await post(`/api/incidents/${incident.id}/notes`, other, { message: 'Restarted pod' }))
        .status,
      201,
    );
    assert.equal(
      (await post(`/api/incidents/${incident.id}/notes`, other, { message: '  ' })).status,
      400,
    );
    const { timeline } = (await get(`/api/incidents/${incident.id}`)).body.data;
    assert.deepEqual(
      timeline.map((e) => e.type),
      ['triggered', 'assigned', 'note'],
    );
  });

  it('detail includes grouped alerts and populated names', async () => {
    await ingest({ serviceId: service.id, title: 'CPU high', severity: 'high' });
    const { incident: inc, alerts } = (await get(`/api/incidents/${incident.id}`)).body.data;
    assert.equal(inc.alertCount, 2);
    assert.equal(alerts.length, 2);
    assert.equal(inc.service.name, 'payments-api');
    assert.equal(inc.assignee.name, 'Assignee');
    // the escalation ladder on the detail page needs the policy's steps with names
    assert.deepEqual(
      inc.service.escalationPolicy.steps.map((st) => [st.user.name, st.waitMinutes]),
      [['Assignee', 5]],
    );
  });

  it('404 for an unknown id, 400 for a malformed one, 401 without a token', async () => {
    assert.equal((await get('/api/incidents/0123456789abcdef01234567')).status, 404);
    assert.equal(
      (await post('/api/incidents/0123456789abcdef01234567/resolve', admin)).status,
      404,
    );
    assert.equal((await get('/api/incidents/nope')).status, 400);
    assert.equal((await request(app).get('/api/incidents')).status, 401);
  });
});

describe('list', () => {
  beforeEach(async () => {
    await ingest({ serviceId: service.id, title: 'Disk full', severity: 'critical' });
    await ingest({ serviceId: service.id, title: 'Latency', severity: 'low' });
    await post(`/api/incidents/${incident.id}/resolve`, admin);
  });

  it('filters by status, severity and assignee=me, newest first', async () => {
    assert.equal((await get('/api/incidents')).body.data.length, 3);
    assert.equal((await get('/api/incidents?status=open')).body.data.length, 2);
    assert.equal((await get('/api/incidents?status=resolved')).body.data.length, 1);
    assert.equal((await get('/api/incidents?severity=critical')).body.data[0].title, 'Disk full');
    assert.equal((await get('/api/incidents?assignee=me', assignee)).body.data.length, 3);
    assert.equal((await get('/api/incidents?assignee=me', other)).body.data.length, 0);
    assert.equal((await get('/api/incidents')).body.data[0].title, 'Latency');
  });

  it('paginates with meta', async () => {
    const res = await get('/api/incidents?limit=2&page=2');
    assert.equal(res.body.data.length, 1);
    assert.deepEqual(res.body.meta, { page: 2, limit: 2, total: 3, pages: 2 });
  });

  it('rejects bad filters with 400', async () => {
    assert.equal((await get('/api/incidents?status=exploded')).status, 400);
    assert.equal((await get('/api/incidents?limit=1000')).status, 400);
  });
});
