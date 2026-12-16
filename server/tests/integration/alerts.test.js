// The acceptance tests for alert ingestion and deduplication (verifies Code0 activity 2).
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const clock = require('../../src/utils/clock');
const Incident = require('../../src/models/Incident');
const Alert = require('../../src/models/Alert');
const IncidentEvent = require('../../src/models/IncidentEvent');
const ApiKey = require('../../src/models/ApiKey');
const Service = require('../../src/models/Service');
const Shift = require('../../src/models/Shift');
const EscalationPolicy = require('../../src/models/EscalationPolicy');
const { createApiKey } = require('../../src/services/serviceService');
const { startDb, clearDb, stopDb } = require('../helpers/db');
const { makeUser } = require('../helpers/users');

const NOW = new Date('2026-12-17T12:00:00Z');
const realNow = clock.now;

before(startDb);
after(stopDb);
afterEach(async () => {
  clock.now = realNow;
  await clearDb();
});

let service, key, oncall, backup;
beforeEach(async () => {
  clock.now = () => new Date(NOW);
  oncall = (await makeUser('responder', 'On Call')).user;
  backup = (await makeUser('responder', 'Backup')).user;
  const policy = await EscalationPolicy.create({
    name: 'p',
    steps: [
      { user: backup.id, waitMinutes: 5 },
      { user: oncall.id, waitMinutes: 10 },
    ],
  });
  service = await Service.create({ name: 'payments-api', escalationPolicy: policy.id });
  await Shift.create({
    service: service.id,
    user: oncall.id,
    startsAt: new Date('2026-12-17T09:00Z'),
    endsAt: new Date('2026-12-17T21:00Z'),
  });
  key = (await createApiKey(service.id, { name: 'test' })).key;
});

const send = (body, k = key) => request(app).post('/api/alerts').set('x-api-key', k).send(body);
const cpu = {
  title: 'CPU above 95%',
  severity: 'high',
  source: 'prometheus',
  details: { host: 'web-1' },
};

describe('POST /api/alerts: new incidents', () => {
  it('creates an incident assigned to the on-call user, with escalation scheduled', async () => {
    const res = await send(cpu);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.deduplicated, false);

    const incident = await Incident.findById(res.body.data.incident._id);
    assert.equal(incident.status, 'triggered');
    assert.equal(incident.isOpen, true);
    assert.equal(incident.alertCount, 1);
    assert.equal(String(incident.service), service.id);
    assert.equal(String(incident.assignee), oncall.id, 'assignee comes from the active shift');
    assert.equal(incident.escalationStep, 0);
    assert.equal(
      incident.nextEscalationAt.toISOString(),
      '2026-12-17T12:05:00.000Z',
      'now + step 0 wait (5 min)',
    );

    const alert = await Alert.findOne();
    assert.equal(String(alert.incident), String(incident._id));
    assert.deepEqual(alert.payload, { host: 'web-1' });
    assert.equal(alert.receivedAt.toISOString(), NOW.toISOString());

    const types = (await IncidentEvent.find({ incident: incident._id })).map((e) => e.type);
    assert.ok(types.includes('triggered'));
  });

  it('leaves the incident unassigned with no escalation when nobody is on call', async () => {
    const bare = await Service.create({ name: 'bare' });
    const bareKey = (await createApiKey(bare.id, { name: 'k' })).key;
    const res = await send(cpu, bareKey);
    assert.equal(res.status, 201);
    const incident = await Incident.findById(res.body.data.incident._id);
    assert.equal(incident.assignee, undefined);
    assert.equal(incident.nextEscalationAt, null);
  });
});

describe('POST /api/alerts: deduplication', () => {
  it('20 identical alerts in sequence -> 1 incident with alertCount 20', async () => {
    const statuses = [];
    for (let i = 0; i < 20; i++) statuses.push((await send(cpu)).status);
    assert.deepEqual(statuses, [201, ...Array(19).fill(202)]);
    const incidents = await Incident.find();
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0].alertCount, 20);
    assert.equal(await Alert.countDocuments({ incident: incidents[0]._id }), 20);
  });

  it('20 identical alerts IN PARALLEL -> still exactly 1 incident with alertCount 20', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => send(cpu)));
    assert.deepEqual(
      results.map((r) => r.status).filter((s) => s >= 400),
      [],
      'no request may fail',
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1, 'exactly one 201');
    const incidents = await Incident.find();
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0].alertCount, 20);
    assert.equal(await Alert.countDocuments({ incident: incidents[0]._id }), 20);
  });

  it('title is compared case- and whitespace-insensitively', async () => {
    await send(cpu);
    const res = await send({ ...cpu, title: '  cpu   ABOVE 95% ' });
    assert.equal(res.status, 202);
    assert.equal(await Incident.countDocuments(), 1);
  });

  it('same title with a different severity -> separate incident', async () => {
    await send(cpu);
    assert.equal((await send({ ...cpu, severity: 'critical' })).status, 201);
    assert.equal(await Incident.countDocuments(), 2);
  });

  it("sender's dedupKey overrides the computed fingerprint", async () => {
    await send({ title: 'Disk 90%', severity: 'medium', dedupKey: 'disk-web-1' });
    const res = await send({ title: 'Disk 97%', severity: 'high', dedupKey: 'disk-web-1' });
    assert.equal(res.status, 202);
    assert.equal(await Incident.countDocuments(), 1);
  });

  it('the same dedupKey on two different services -> two incidents', async () => {
    const other = await Service.create({ name: 'other' });
    const otherKey = (await createApiKey(other.id, { name: 'k' })).key;
    await send({ ...cpu, dedupKey: 'shared' });
    assert.equal((await send({ ...cpu, dedupKey: 'shared' }, otherKey)).status, 201);
    assert.equal(await Incident.countDocuments(), 2);
  });

  it('an alert after the incident is resolved opens a NEW incident', async () => {
    const first = await send(cpu);
    await Incident.updateOne(
      { _id: first.body.data.incident._id },
      { status: 'resolved', isOpen: false },
    );
    const res = await send(cpu);
    assert.equal(res.status, 201);
    assert.notEqual(res.body.data.incident._id, first.body.data.incident._id);
  });

  it('an acknowledged incident still collects matching alerts', async () => {
    const first = await send(cpu);
    await Incident.updateOne({ _id: first.body.data.incident._id }, { status: 'acknowledged' });
    assert.equal((await send(cpu)).status, 202);
    assert.equal(await Incident.countDocuments(), 1);
  });
});

describe('POST /api/alerts: auth and validation', () => {
  it('401 for a missing, wrong or revoked key', async () => {
    assert.equal((await request(app).post('/api/alerts').send(cpu)).status, 401);
    assert.equal((await send(cpu, 'qk_wrong')).body.error.code, 'INVALID_API_KEY');
    await ApiKey.updateMany({}, { revokedAt: new Date() });
    assert.equal((await send(cpu)).status, 401);
    assert.equal(await Incident.countDocuments(), 0);
  });

  it('records lastUsedAt on the key', async () => {
    await send(cpu);
    assert.ok((await ApiKey.findOne()).lastUsedAt);
  });

  it('400 with field errors for a malformed payload', async () => {
    const res = await send({ severity: 'apocalyptic' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.error.details.map((d) => d.field).sort(), ['severity', 'title']);
  });
});
