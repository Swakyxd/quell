// Acceptance tests for the escalation worker's service (verifies Code0 activity 4).
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const clock = require('../../src/utils/clock');
const Incident = require('../../src/models/Incident');
const IncidentEvent = require('../../src/models/IncidentEvent');
const Service = require('../../src/models/Service');
const Shift = require('../../src/models/Shift');
const EscalationPolicy = require('../../src/models/EscalationPolicy');
const { ingest } = require('../../src/services/alertService');
const incidentService = require('../../src/services/incidentService');
const { nextEscalation, escalateOne, runDue } = require('../../src/services/escalationService');
const { startDb, clearDb, stopDb } = require('../helpers/db');
const { makeUser } = require('../helpers/users');

const NOW = new Date('2026-12-17T12:00:00Z');
const realNow = clock.now;
// Minutes after the frozen NOW, so a deadline reads as the sum of the waits before it.
const at = (min) => new Date(NOW.getTime() + min * 60_000);

before(startDb);
after(stopDb);
afterEach(async () => {
  clock.now = realNow;
  await clearDb();
});

describe('nextEscalation (pure)', () => {
  const steps = [
    { user: 'alice', waitMinutes: 5 },
    { user: 'bob', waitMinutes: 10 },
    { user: 'carol', waitMinutes: 15 },
  ];

  it('moves to the next step, its user, and now + THAT step', () => {
    assert.deepEqual(nextEscalation({ steps }, 0, NOW), {
      exhausted: false,
      step: 1,
      user: 'bob',
      nextEscalationAt: at(10),
    });
  });

  it('is exhausted after the last step when there is no repeat', () => {
    assert.equal(nextEscalation({ steps }, 1, NOW).user, 'carol', 'step 1 -> last step');
    assert.deepEqual(
      nextEscalation({ steps }, 2, NOW),
      { exhausted: true },
      '3 steps x 1 run = 3 total, so there is nothing after step 2',
    );
  });

  it('repeatCount loops back round to the first person', () => {
    // 2 steps with repeatCount 1 run as steps 0,1,2,3: step n uses steps[n % 2].
    const policy = { steps: steps.slice(0, 2), repeatCount: 1 };
    assert.deepEqual(nextEscalation(policy, 1, NOW), {
      exhausted: false,
      step: 2,
      user: 'alice',
      nextEscalationAt: at(5),
    });
    assert.equal(nextEscalation(policy, 2, NOW).user, 'bob', 'step 3 wraps to steps[1]');
    assert.deepEqual(nextEscalation(policy, 3, NOW), { exhausted: true }, '2 x (1+1) = 4 runs');
  });

  it('is exhausted when there is no policy or no steps at all', () => {
    assert.deepEqual(nextEscalation(undefined, 0, NOW), { exhausted: true });
    assert.deepEqual(nextEscalation(null, 0, NOW), { exhausted: true });
    assert.deepEqual(nextEscalation({ steps: [] }, 0, NOW), { exhausted: true });
  });
});

// Edge cases for Code0's bug #9 fix (skipping the current assignee), checked by hand.
describe('nextEscalation skips the current assignee', () => {
  const steps = [
    { user: 'alice', waitMinutes: 5 },
    { user: 'bob', waitMinutes: 10 },
    { user: 'carol', waitMinutes: 15 },
  ];

  it("jumps over the assignee and uses the landing step's own wait", () => {
    assert.deepEqual(nextEscalation({ steps }, 0, NOW, 'bob'), {
      exhausted: false,
      step: 2,
      user: 'carol',
      nextEscalationAt: at(15),
    });
  });

  it('without an assignee nothing is skipped', () => {
    assert.equal(nextEscalation({ steps }, 0, NOW, null).user, 'bob');
  });

  it('is exhausted when every remaining step is the assignee', () => {
    const onlyBob = { steps: [{ user: 'bob', waitMinutes: 5 }], repeatCount: 3 };
    assert.deepEqual(nextEscalation(onlyBob, 0, NOW, 'bob'), { exhausted: true });
    assert.deepEqual(nextEscalation({ steps }, 1, NOW, 'carol'), { exhausted: true });
  });

  it('a person listed twice is only skipped while they hold the incident', () => {
    const policy = { steps: [steps[0], steps[1], steps[0], steps[2]] }; // alice, bob, alice, carol
    assert.equal(nextEscalation(policy, 0, NOW, 'alice').user, 'bob');
    assert.equal(nextEscalation(policy, 1, NOW, 'bob').user, 'alice');
    assert.equal(nextEscalation(policy, 1, NOW, 'alice').step, 3, 'alice at step 2 skipped');
  });

  it('compares ObjectIds by value, not by reference', () => {
    const id = new mongoose.Types.ObjectId();
    const policy = { steps: [steps[0], { user: id, waitMinutes: 10 }, steps[2]] };
    assert.equal(nextEscalation(policy, 0, NOW, new mongoose.Types.ObjectId(id)).user, 'carol');
  });
});

describe('runDue', () => {
  let alice, bob, carol, service, incident;
  beforeEach(async () => {
    clock.now = () => new Date(NOW);
    alice = (await makeUser('responder', 'Alice')).user;
    bob = (await makeUser('responder', 'Bob')).user;
    carol = (await makeUser('responder', 'Carol')).user;
    // No shift, so the assignee comes from step 0 of the policy. Distinct waits (5/10/15) make
    // each deadline from NOW unambiguous: 12:05, then 12:15, then 12:30.
    const policy = await EscalationPolicy.create({
      name: 'p',
      steps: [
        { user: alice.id, waitMinutes: 5 },
        { user: bob.id, waitMinutes: 10 },
        { user: carol.id, waitMinutes: 15 },
      ],
    });
    service = await Service.create({ name: 'payments-api', escalationPolicy: policy.id });
    ({ incident } = await ingest({ serviceId: service.id, title: 'CPU high', severity: 'high' }));
    assert.equal(incident.nextEscalationAt.toISOString(), at(5).toISOString(), 'fixture sanity');
  });

  const reload = () => Incident.findById(incident._id);
  const typesOf = async () =>
    (await IncidentEvent.find({ incident: incident._id }).sort({ at: 1, _id: 1 })).map(
      (e) => e.type,
    );

  it('does nothing one second before the wait is up', async () => {
    assert.equal(await runDue(new Date(at(5).getTime() - 1000)), 0);
    const saved = await reload();
    assert.equal(saved.escalationStep, 0);
    assert.equal(String(saved.assignee), alice.id);
    assert.equal(saved.nextEscalationAt.toISOString(), at(5).toISOString());
    assert.deepEqual(await typesOf(), ['triggered', 'assigned'], 'no escalation event');
  });

  it("escalates at exactly the deadline, scheduling the NEXT step's wait", async () => {
    assert.equal(await runDue(at(5)), 1);
    const saved = await reload();
    assert.equal(saved.escalationStep, 1);
    assert.equal(String(saved.assignee), bob.id);
    assert.equal(saved.status, 'triggered');
    assert.equal(
      saved.nextEscalationAt.toISOString(),
      at(15).toISOString(),
      "12:05 + step 1's 10 min, not step 0's 5 min",
    );
  });

  it('logs an escalated event naming the new assignee', async () => {
    await runDue(at(5));
    const event = await IncidentEvent.findOne({ incident: incident._id, type: 'escalated' });
    assert.ok(event.message.includes('Bob'), `message should name Bob: ${event.message}`);
    assert.ok(event.message.includes('step 2'), 'steps are 1-based in the message');
    assert.equal(event.at.toISOString(), at(5).toISOString());
    assert.equal(event.actor, null, 'the system escalated, not a person');
  });

  it('two workers at the same instant escalate exactly once', async () => {
    const counts = await Promise.all([runDue(at(5)), runDue(at(5))]);
    assert.equal(
      counts[0] + counts[1],
      1,
      `exactly one worker may claim the incident, got ${JSON.stringify(counts)}`,
    );
    const saved = await reload();
    assert.equal(saved.escalationStep, 1, 'one step, not two');
    assert.equal(String(saved.assignee), bob.id);
    assert.equal(
      await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalated' }),
      1,
    );
  });

  // Added by hand after Code0's tests: deleting the escalationStep guard from the claim filter
  // still passed all of them, because the same-instant race is also blocked by nextEscalationAt.
  // The guard matters when a slow worker acts on a copy it read before another worker escalated.
  it('a slow worker holding a stale copy cannot escalate the incident again', async () => {
    const stale = await reload(); // step 0, read by a worker that then stalls
    assert.equal(await runDue(at(5)), 1, 'a fast worker escalates to step 1 (Bob), next at 12:15');

    // The stale worker wakes after 12:15, so "nextEscalationAt <= now" alone no longer protects us.
    assert.equal(await escalateOne(stale, at(20)), false);
    const current = await reload();
    assert.equal(current.escalationStep, 1);
    assert.equal(String(current.assignee), bob.id);
    assert.equal((await typesOf()).filter((t) => t === 'escalated').length, 1);
  });

  it('does not escalate an incident acknowledged before the deadline', async () => {
    await incidentService.acknowledge(incident.id, alice);
    assert.equal(await runDue(at(5)), 0);
    const saved = await reload();
    assert.equal(saved.status, 'acknowledged');
    assert.equal(saved.escalationStep, 0);
    assert.equal(String(saved.assignee), alice.id, 'still with whoever acknowledged');
    assert.equal(
      await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalated' }),
      0,
    );
  });

  it('does not escalate an incident resolved before the deadline', async () => {
    await incidentService.resolve(incident.id, bob);
    assert.equal(await runDue(at(5)), 0);
    const saved = await reload();
    assert.equal(saved.status, 'resolved');
    assert.equal(saved.escalationStep, 0);
    assert.equal(
      await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalated' }),
      0,
    );
  });

  it('stops after the last step and records escalation_exhausted', async () => {
    // Walk the policy: 12:05 -> Bob (step 1), 12:15 -> Carol (step 2), 12:30 -> nothing left.
    assert.equal(await runDue(at(5)), 1);
    assert.equal(await runDue(at(15)), 1);
    const beforeExhaust = await reload();
    assert.equal(beforeExhaust.escalationStep, 2);
    assert.equal(String(beforeExhaust.assignee), carol.id);
    assert.equal(beforeExhaust.nextEscalationAt.toISOString(), at(30).toISOString());

    assert.equal(await runDue(at(30)), 1, 'the exhausting run still counts as handled');
    const saved = await reload();
    assert.equal(saved.nextEscalationAt, null, 'nothing more is scheduled');
    assert.equal(saved.status, 'triggered', 'still nobody has acknowledged');
    assert.equal(String(saved.assignee), carol.id, 'the last step keeps the incident');
    assert.equal(
      await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalation_exhausted' }),
      1,
    );
    assert.equal(await runDue(at(60)), 0, 'a later tick finds nothing: null is not <= a date');
  });
});

// Bug #9 in docs/bug-log.md, reproduced before fixing (Code0 activity 4).
// Seen on Atlas: checkout-web had Bob on call, and the incident "escalated" to Bob again.
describe('escalation hands off to someone new', () => {
  it('never escalates to the person who is already assigned', async () => {
    clock.now = () => new Date(NOW);
    const alice = (await makeUser('responder', 'Alice')).user;
    const bob = (await makeUser('responder', 'Bob')).user;
    const carol = (await makeUser('responder', 'Carol')).user;
    const policy = await EscalationPolicy.create({
      name: 'p',
      steps: [
        { user: alice.id, waitMinutes: 5 },
        { user: bob.id, waitMinutes: 10 },
        { user: carol.id, waitMinutes: 15 },
      ],
    });
    const service = await Service.create({ name: 'checkout-web', escalationPolicy: policy.id });
    // Bob is on call, so the incident is assigned to Bob (not to step 0's Alice).
    await Shift.create({ service: service.id, user: bob.id, startsAt: at(-60), endsAt: at(600) });
    const { incident } = await ingest({
      serviceId: service.id,
      title: 'p95 latency',
      severity: 'high',
    });
    assert.equal(String(incident.assignee), bob.id, 'fixture: Bob is the on-call assignee');

    await runDue(at(5)); // Bob didn't acknowledge in time

    const after = await Incident.findById(incident._id);
    assert.notEqual(String(after.assignee), bob.id, 'escalation must page someone other than Bob');
    assert.equal(String(after.assignee), carol.id, 'Bob is skipped, so Carol is next');
  });
});
