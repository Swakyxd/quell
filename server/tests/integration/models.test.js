// Verifies the Code0-generated models (Code0 activity 1) against the data model in the build plan.
const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Service = require('../../src/models/Service');
const ApiKey = require('../../src/models/ApiKey');
const EscalationPolicy = require('../../src/models/EscalationPolicy');
const Shift = require('../../src/models/Shift');
const { startDb, clearDb, stopDb } = require('../helpers/db');

before(startDb);
afterEach(clearDb);
after(stopDb);

const id = () => new mongoose.Types.ObjectId();
const errorsOf = (doc) =>
  doc.validate().then(
    () => [],
    (err) => Object.keys(err.errors),
  );

describe('Service', () => {
  it('defaults reopenWindowMinutes to 10 and enforces a unique name', async () => {
    const s = await Service.create({ name: 'payments-api' });
    assert.equal(s.reopenWindowMinutes, 10);
    await assert.rejects(Service.create({ name: 'payments-api' }), { code: 11000 });
  });
});

describe('ApiKey', () => {
  it('never exposes keyHash, in queries or in JSON', async () => {
    const k = await ApiKey.create({
      name: 'k',
      prefix: 'qk_abcde',
      keyHash: 'h'.repeat(64),
      service: id(),
    });
    assert.equal(k.toJSON().keyHash, undefined);
    const loaded = await ApiKey.findById(k._id);
    assert.equal(loaded.keyHash, undefined);
    // ...but it can still be used in a filter, which is how apiKeyAuth will look keys up
    assert.ok(await ApiKey.findOne({ keyHash: 'h'.repeat(64), revokedAt: null }));
  });
});

describe('EscalationPolicy', () => {
  it('rejects a policy with no steps, whether steps is empty or omitted', async () => {
    assert.deepEqual(await errorsOf(new EscalationPolicy({ name: 'p', steps: [] })), ['steps']);
    assert.deepEqual(await errorsOf(new EscalationPolicy({ name: 'p' })), ['steps']);
  });

  it('enforces waitMinutes 1-1440 and a user on every step', async () => {
    const p = new EscalationPolicy({
      name: 'p',
      steps: [{ waitMinutes: 0 }, { user: id(), waitMinutes: 2000 }],
    });
    assert.deepEqual((await errorsOf(p)).sort(), [
      'steps.0.user',
      'steps.0.waitMinutes',
      'steps.1.waitMinutes',
    ]);
  });
});

describe('Shift', () => {
  const base = { service: id(), user: id(), startsAt: new Date('2026-12-17T09:00Z') };

  it('rejects endsAt equal to or before startsAt', async () => {
    assert.deepEqual(await errorsOf(new Shift({ ...base, endsAt: base.startsAt })), ['endsAt']);
    assert.deepEqual(
      await errorsOf(new Shift({ ...base, endsAt: new Date('2026-12-17T08:00Z') })),
      ['endsAt'],
    );
    assert.deepEqual(
      await errorsOf(new Shift({ ...base, endsAt: new Date('2026-12-17T17:00Z') })),
      [],
    );
  });

  it('has the { service, startsAt } index the on-call lookup needs', async () => {
    const indexes = await Shift.collection.indexes();
    assert.ok(indexes.some((i) => JSON.stringify(i.key) === '{"service":1,"startsAt":1}'));
  });
});
