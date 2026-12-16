const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const clock = require('../../src/utils/clock');
const Service = require('../../src/models/Service');
const { ingest } = require('../../src/services/alertService');
const { startDb, clearDb, stopDb } = require('../helpers/db');
const { makeUser } = require('../helpers/users');

before(startDb);
after(stopDb);
const realNow = clock.now;
afterEach(async () => {
  clock.now = realNow;
  await clearDb();
});

let admin, incident;
const at = (min) => () => new Date(Date.UTC(2026, 11, 17, 10, min));
beforeEach(async () => {
  admin = await makeUser('admin', 'Admin');
  const service = await Service.create({ name: 'payments-api' });
  clock.now = at(0);
  ({ incident } = await ingest({ serviceId: service.id, title: 'DB down', severity: 'critical' }));
  await ingest({ serviceId: service.id, title: 'DB down', severity: 'critical' });
});

const call = (method, path, body) =>
  request(app)[method](`/api/incidents/${incident.id}${path}`).set(admin.auth).send(body);

describe('post-mortem', () => {
  it('404 before the incident is resolved', async () => {
    assert.equal((await call('get', '/postmortem')).status, 404);
  });

  it('is generated on resolve from the timeline', async () => {
    clock.now = at(3);
    await call('post', '/acknowledge');
    clock.now = at(5);
    await call('post', '/notes', { message: 'Failed over to replica' });
    clock.now = at(12);
    await call('post', '/resolve');

    // Incident.createdAt comes from the real clock (Mongoose timestamps), so check duration
    // via the generated fields we control and the shape of the timeline.
    const pm = (await call('get', '/postmortem')).body.data;
    assert.equal(pm.summary.title, 'DB down');
    assert.equal(pm.summary.service, 'payments-api');
    assert.equal(pm.summary.alertCount, 2);
    assert.equal(pm.summary.acknowledgedBy, 'Admin');
    assert.equal(pm.summary.resolvedBy, 'Admin');
    assert.deepEqual(
      pm.timeline.map((e) => [e.type, e.actor]),
      [
        ['triggered', 'system'],
        ['acknowledged', 'Admin'],
        ['note', 'Admin'],
        ['resolved', 'Admin'],
      ],
    );
    assert.equal(pm.timeline[2].message, 'Failed over to replica');
    assert.equal(pm.rootCause, '');
  });

  it('saves edits to root cause and action items but keeps the generated summary', async () => {
    await call('post', '/resolve');
    const res = await call('put', '/postmortem', {
      rootCause: 'Disk filled up',
      actionItems: '- Add disk alert',
    });
    assert.equal(res.status, 200);
    const pm = (await call('get', '/postmortem')).body.data;
    assert.equal(pm.rootCause, 'Disk filled up');
    assert.equal(pm.actionItems, '- Add disk alert');
    assert.equal(pm.summary.title, 'DB down');
    assert.equal((await call('put', '/postmortem', {})).status, 400);
  });
});
