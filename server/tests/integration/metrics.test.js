const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../../src/app');
const Incident = require('../../src/models/Incident');
const Alert = require('../../src/models/Alert');
const { summary, daily } = require('../../src/services/metricsService');
const { startDb, clearDb, stopDb } = require('../helpers/db');
const { makeUser } = require('../helpers/users');

before(startDb);
afterEach(clearDb);
after(stopDb);

const t = (min) => new Date(Date.UTC(2026, 11, 17, 10, min));
const range = { from: new Date(Date.UTC(2026, 11, 17)), to: new Date(Date.UTC(2026, 11, 18)) };

describe('metrics summary', () => {
  let service;
  beforeEach(async () => {
    service = new mongoose.Types.ObjectId();
    // Hand-calculated fixture of 4 incidents:
    //   A: ack after 2 min,  resolved after 10 min
    //   B: ack after 4 min,  resolved after 30 min
    //   C: ack after 6 min,  still open
    //   D: never acked,      still open
    // MTTA = (2+4+6)/3 = 4 min (D excluded). MTTR = (10+30)/2 = 20 min (C, D excluded).
    const base = { service, fingerprint: 'f', title: 't', severity: 'high', createdAt: t(0) };
    await Incident.collection.insertMany([
      {
        ...base,
        fingerprint: 'a',
        isOpen: false,
        status: 'resolved',
        acknowledgedAt: t(2),
        resolvedAt: t(10),
      },
      {
        ...base,
        fingerprint: 'b',
        isOpen: false,
        status: 'resolved',
        acknowledgedAt: t(4),
        resolvedAt: t(30),
      },
      { ...base, fingerprint: 'c', isOpen: true, status: 'acknowledged', acknowledgedAt: t(6) },
      { ...base, fingerprint: 'd', isOpen: true, status: 'triggered' },
      // outside the range: must be ignored
      {
        ...base,
        fingerprint: 'old',
        createdAt: new Date(Date.UTC(2026, 0, 1)),
        isOpen: false,
        acknowledgedAt: t(0),
      },
    ]);
    const alert = {
      service,
      fingerprint: 'f',
      title: 't',
      severity: 'high',
      receivedAt: t(1),
      incident: service,
    };
    await Alert.collection.insertMany(Array.from({ length: 40 }, () => ({ ...alert })));
  });

  it('matches the hand-calculated MTTA, MTTR, counts and noise reduction', async () => {
    const s = await summary(range);
    assert.equal(s.incidents, 4);
    assert.equal(s.openIncidents, 2);
    assert.equal(s.alerts, 40);
    assert.equal(s.mttaMinutes, 4);
    assert.equal(s.mttrMinutes, 20);
    assert.equal(s.noiseReduction, 90, '1 - 4/40 = 90%');
  });

  it('returns nulls, not NaN or 0, for an empty range', async () => {
    const s = await summary({
      from: new Date(Date.UTC(2020, 0, 1)),
      to: new Date(Date.UTC(2020, 0, 2)),
    });
    assert.deepEqual(
      [s.incidents, s.alerts, s.mttaMinutes, s.mttrMinutes, s.noiseReduction],
      [0, 0, null, null, null],
    );
  });

  it('GET /api/metrics/summary validates the range', async () => {
    const { auth } = await makeUser();
    const ok = await request(app)
      .get(`/api/metrics/summary?from=${range.from.toISOString()}&to=${range.to.toISOString()}`)
      .set(auth);
    assert.equal(ok.body.data.mttaMinutes, 4);
    const bad = await request(app)
      .get('/api/metrics/summary?from=2026-12-18&to=2026-12-17')
      .set(auth);
    assert.equal(bad.status, 400);
    assert.equal(
      (await request(app).get('/api/metrics/summary?from=banana').set(auth)).status,
      400,
    );
  });
});

describe('metrics daily (dashboard charts)', () => {
  it('buckets by day in the given time zone, fills empty days, computes per-day MTTA', async () => {
    const service = new mongoose.Types.ObjectId();
    const at = (d, h, m = 0) => new Date(Date.UTC(2026, 11, d, h, m));
    const base = { service, title: 't', isOpen: false, status: 'resolved' };
    await Incident.collection.insertMany([
      // 15 Dec 20:00 UTC is 16 Dec 01:30 in Kolkata: must land on the 16th there
      {
        ...base,
        fingerprint: 'a',
        severity: 'critical',
        createdAt: at(15, 20),
        acknowledgedAt: at(15, 20, 4),
      },
      {
        ...base,
        fingerprint: 'b',
        severity: 'high',
        createdAt: at(16, 9),
        acknowledgedAt: at(16, 9, 2),
      },
      { ...base, fingerprint: 'c', severity: 'high', createdAt: at(16, 10) }, // never acked
    ]);
    await Alert.collection.insertMany(
      [at(15, 20), at(15, 20), at(16, 9)].map((receivedAt) => ({
        service,
        fingerprint: 'f',
        title: 't',
        severity: 'high',
        receivedAt,
      })),
    );

    const days = await daily({ from: at(14, 18, 30), to: at(17, 18, 30), tz: 'Asia/Kolkata' });
    assert.deepEqual(
      days.map((d) => [d.date, d.critical, d.high, d.incidents, d.alerts, d.mttaMinutes]),
      [
        ['2026-12-15', 0, 0, 0, 0, null], // empty day still present
        ['2026-12-16', 1, 2, 3, 3, 3], // MTTA (4 + 2) / 2 acked = 3 min
        ['2026-12-17', 0, 0, 0, 0, null],
      ],
    );
  });

  it('GET /api/metrics/daily validates the time zone and requires auth', async () => {
    const { auth } = await makeUser();
    const ok = await request(app).get('/api/metrics/daily?tz=Asia/Kolkata').set(auth);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.length >= 7, true);
    const bad = await request(app).get('/api/metrics/daily?tz=Mars/Base').set(auth);
    assert.equal(bad.status, 400);
    assert.equal((await request(app).get('/api/metrics/daily')).status, 401);
  });
});
