# Activity 3: Escalation tests (Test Writer)

> Exported from Code0's local session history (`frigga.code0/agent-sessions`). Prompts and Code0's replies are verbatim; tool *results* are omitted and anything resembling a secret is redacted.

### Prompt

```text
Can you write tests for server/src/services/escalationService.js? Put them in server/tests/integration/escalation.test.js.

Quick background: when an incident isn't acknowledged in time, runDue() hands it to the next person on the service's escalation policy. nextEscalation() is the pure function that works out who's next, and runDue() is what the worker calls every 30 seconds.

Please follow the style of the existing tests. Look at tests/integration/alerts.test.js: it uses node:test and node:assert, startDb/clearDb/stopDb from tests/helpers/db.js, makeUser from tests/helpers/users.js, and it freezes time by overriding clock.now. Create incidents with ingest() from alertService rather than inserting them by hand, so they look real. Pass explicit times to runDue(now) instead of waiting.

The cases I care about most:
- nextEscalation on its own: the normal next step, the last step, repeatCount looping back to the first person, no policy at all
- nothing happens a second before the wait time is up
- escalation happens at exactly the wait time, to the next user, with nextEscalationAt pushed forward by that step's wait
- running runDue twice at the same instant (Promise.all) escalates only once
- acknowledging or resolving before the deadline means no escalation
- after the last step with no repeats, nextEscalationAt becomes null and an escalation_exhausted event is logged
- the timeline gets an "escalated" event with the new person's name

Run cd server && npm test when you're done and make sure everything passes.
```

<details><summary>Code0 actions (8 tool calls, results omitted)</summary>

- `Read` `server/src/services/escalationService.js`
- `Read` `server/tests/helpers/users.js`
- `Bash` `cd server && ls tests/integration tests/unit 2>/dev/null; echo "--- services ---"; ls src/services`
- `Read` `server/src/services/incidentService.js`
- `Read` `server/tests/integration/metrics.test.js`
- `mcp__code0-agent__spawn_agent` 
- `Read` `server/src/utils/transitions.js`
- `Read` `server/src/services/postmortemService.js`

</details>

### Code0's reply

I'll read the service and helpers first, then hand the drafting to the test-writer specialist.Now I have what I need. Handing the drafting to the test-writer specialist, with the service source and conventions inlined (it sees none of this conversation):While that runs, let me verify a couple of things I'll need to check its output against.Verified the pieces I'll need to check the draft against: `resolve()` → `postmortemService.generate()` works fine in tests (no external calls), the exhausted branch sets only `nextEscalationAt: null` so status and assignee are untouched, and the repeat arithmetic I handed over checks out (2 steps / repeatCount 1 → steps 0,1,2,3, where step 1 → `steps[2 % 2]` = the first person again).

Test Writer is drafting now. I'll check its output against the real service, write the file, and run `npm test` when it reports back.

### Prompt

```text
Results from a helper: Write an integration test file for an escalation service in…
```

<details><summary>Code0 actions (15 tool calls, results omitted)</summary>

- `Bash` `cd "~/Library/Application Support/Code/User/globalStorage/frigga.code0/agent-sessions" && wc -c s1797451367132601.jsonl && node -e " const fs=`
- `Bash` `cd "~/Library/Application Support/Code/User/globalStorage/frigga.code0/agent-sessions" && node -e " const fs=require('fs'); const lines=fs.rea`
- `Bash` `cd "~/Library/Application Support/Code/User/globalStorage/frigga.code0/agent-sessions" && node -e " const fs=require('fs'); const lines=fs.rea`
- `Read` `/tmp/tw.txt`
- `Read` `/tmp/tw.txt`
- `Bash` `node -e " const fs=require('fs'); const t=fs.readFileSync('/tmp/tw.txt','utf8'); const m=t.match(/\`\`\`js\n([\s\S]*?)\n\`\`\`/); fs.writeFileSync('/tmp/escalat`
- `Read` `/tmp/escalation.test.js`
- `Bash` `cd server && node -e "console.log(JSON.stringify(require('./package.json').scripts,null,2))"`
- `Bash` `cp /tmp/escalation.test.js server/tests/integration/escalation.test.js && npx prettier --write tests/integration/escalation.test.js && npx eslint tests/integrat`
- `Bash` `npm test 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | tail -50`
- `Bash` `npm test 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | grep -B2 -A 14 "nextEscalation (pure)"`
- `Write` `server/tests/integration/_scratch.check.js`
- `Bash` `node --test --require ./tests/helpers/env.js tests/integration/_scratch.check.js 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | head -30`
- `Bash` `rm server/tests/integration/_scratch.check.js && npm test 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | tail -10 && npm run lint 2>&1 | tail -3`
- `mcp__code0-agent__memory_append` 

</details>

### Code0's reply

The helper's report got truncated mid-file. Let me pull the complete version from its transcript.Now I have the complete file. Writing it out:All 11 pass. One thing I want to confirm before calling it done: that the parallel test is actually contesting the claim rather than passing by accident (if the two `runDue` calls ran sequentially, the second would see a future deadline and return 0 anyway — same assertion, wrong reason).Confirmed: `due-query reads: [[0],[0]]` — both workers saw the incident at step 0 and both tried to claim it; only one won. The test is genuinely exercising the race. Removing the scratch file:Written to `server/tests/integration/escalation.test.js` — 11 tests, all your cases. **77/77 pass, lint clean.** I asked the test-writer specialist to draft it, then checked it against the service and verified one thing myself before accepting.

Structure: a `nextEscalation (pure)` block that calls the function with plain objects (no DB — the user ids are just strings, since the pure function passes them through), and a `runDue` block built on a 3-step policy with 5/10/15 minute waits and users Alice/Bob/Carol. Distinct waits make every deadline unambiguous from the frozen `NOW`: 12:05, 12:15, 12:30. No shift in the fixture, so `ingest` assigns from policy step 0.

**The one thing worth telling you.** Your parallel test would have passed for the wrong reason. If the two `runDue(at(5))` calls had happened to run sequentially, the second would see `escalationStep 1` with a deadline of 12:15, find nothing due, and return 0 — the counts still sum to 1, assertion green, race never tested. So I instrumented `Incident.find` in a throwaway check and confirmed both workers really read the incident at step 0 before either claimed it (`due-query reads: [[0],[0]]`, counts `[1,0]`). The contention is real. I deleted the scratch file and noted this in my diary, since the same trap applies if that claim filter ever changes.

Two details the helper got right that I'd have had to look up:

- `at(15)` for the post-escalation deadline, not `at(10)` — the new deadline is 12:05 + step 1's 10 minutes, so it compounds off the tick, not off `NOW`.
- The exhaustion test ends with `runDue(at(60))` returning 0. That relies on MongoDB type bracketing: `{$lte: <Date>}` doesn't match `null`, so a cleared `nextEscalationAt` drops out of the worker's query. Worth knowing, because it's the mechanism that stops the final step re-firing forever.

**Four findings about the service itself**, from the helper, all of which I confirmed in the source — none of them break the tests:

1. **Deadline drift** (`escalationService.js:23`) — `nextEscalationAt` is computed from the tick's `now`, not the deadline that just fired. A worker running 90s late pushes every later step 90s out, and it accumulates. Basing it on `incident.nextEscalationAt` would hold the schedule fixed.
2. **Exhaustion doesn't advance `escalationStep`** — the incident sits at the last step forever. Harmless now because `nextEscalationAt: null` ends the loop, but any future reopen path that resets it would re-escalate the final step.
3. **The event write isn't inside the claim** (`:38`–`:63`) — a crash between the `findOneAndUpdate` and `IncidentEvent.create` leaves an escalated incident with no timeline entry.
4. **No `assigned` event on escalation** — ingest logs `assigned` for the first assignee, escalation logs only `escalated`, so assignment history in the timeline is incomplete.

Not covered, all reachable only through `runDue` since `escalateOne` isn't exported: the `.limit(100)` backlog, and a deleted user falling back to `'unknown user'` in the event message. Say the word on any of the four findings and I'll fix them — they're service changes, so I've left the code alone.

---

## Sub-agent: Test Writer

### Prompt

```text
Write an integration test file for an escalation service in a Node/Express/Mongoose alerting app ("quell"). Repo is checked out at ~/Documents/frigga-cloud-project (server code under `server/`). Read the real files there before drafting — paths below. Report the complete test file content back to me as one code block; do NOT write any file yourself.

TARGET FILE TO TEST: server/src/services/escalationService.js
Its full current source:

```js
const Incident = require('../models/Incident');
const IncidentEvent = require('../models/IncidentEvent');
const Service = require('../models/Service');
const User = require('../models/User');
const clock = require('../utils/clock');

/**
 * Pure: where does escalation go after `step`?
 * escalationStep counts across repeats, so with 3 steps and repeatCount 1 the steps run
 * 0,1,2,3,4,5 and the user for step n is steps[n % 3]. Total runs = steps × (repeatCount + 1).
 */
function nextEscalation(policy, step, now) {
  const steps = policy?.steps ?? [];
  const total = steps.length * ((policy?.repeatCount ?? 0) + 1);
  const next = step + 1;
  if (next >= total) return { exhausted: true };
  const { user, waitMinutes } = steps[next % steps.length];
  return { exhausted: false, step: next, user, nextEscalationAt: new Date(now.getTime() + waitMinutes * 60_000) };
}

/** Escalate one due incident. Returns false if another worker (or an acknowledge) got there first. */
async function escalateOne(incident, now) {
  const service = await Service.findById(incident.service).populate('escalationPolicy');
  const next = nextEscalation(service?.escalationPolicy, incident.escalationStep, now);
  const changes = next.exhausted
    ? { nextEscalationAt: null }
    : { escalationStep: next.step, assignee: next.user, nextEscalationAt: next.nextEscalationAt };
  // The claim: match on the step we read. If two workers run at once, or someone acknowledges in
  // between, only one update matches and the others become no-ops. No double escalation.
  const claimed = await Incident.findOneAndUpdate(
    { _id: incident._id, status: 'triggered', escalationStep: incident.escalationStep, nextEscalationAt: { $lte: now } },
    changes,
  );
  if (!claimed) return false;
  if (next.exhausted) {
    await IncidentEvent.create({ incident: incident._id, type: 'escalation_exhausted', at: now, message: 'Escalation policy exhausted; nobody acknowledged' });
  } else {
    const user = await User.findById(next.user, 'name');
    await IncidentEvent.create({ incident: incident._id, type: 'escalated', at: now, message: `Not acknowledged in time; escalated to ${user?.name ?? 'unknown user'} (step ${next.step + 1})` });
  }
  return true;
}

/** Escalate every triggered incident whose nextEscalationAt has passed. Safe to run concurrently. */
async function runDue(now = clock.now()) {
  const due = await Incident.find({ status: 'triggered', nextEscalationAt: { $lte: now } })
    .sort({ nextEscalationAt: 1 })
    .limit(100);
  let escalated = 0;
  for (const incident of due) if (await escalateOne(incident, now)) escalated++;
  return escalated;
}

module.exports = { nextEscalation, runDue };
```

OUTPUT PATH (for the header/require depth): server/tests/integration/escalation.test.js

STYLE TO FOLLOW — read server/tests/integration/alerts.test.js and server/tests/integration/metrics.test.js and match them closely:
- `node:test` (`describe, it, before, after, beforeEach, afterEach`) and `node:assert/strict` as `assert`.
- `const { startDb, clearDb, stopDb } = require('../helpers/db')`, `const { makeUser } = require('../helpers/users')`.
- `before(startDb); after(stopDb);` and an `afterEach` that restores `clock.now` then calls `clearDb()`.
- Freeze time: `const clock = require('../../src/utils/clock'); const realNow = clock.now;` then in beforeEach `clock.now = () => new Date(NOW)`.
- Terse, dense tests. Assertion messages explaining non-obvious expectations (see alerts.test.js). Comments only where the arithmetic needs explaining.
- 2-space indent, single quotes, semicolons, trailing commas (prettier defaults, printWidth 100).

KEY API FACTS you must use correctly:
- `makeUser(role = 'responder', name)` returns `{ user, auth }`. `user.id` is the string id.
- Create incidents with `const { ingest } = require('../../src/services/alertService')`, signature:
  `ingest({ serviceId, title, severity, source, dedupKey, details })` → `{ incident, alert, deduplicated }`.
  ingest sets: status 'triggered', escalationStep 0, assignee = whoever `oncallService.currentFor` returns (active Shift user, else policy step 0 user, else none), and nextEscalationAt = clock.now() + policy.steps[0].waitMinutes.
- `EscalationPolicy` steps are `{ user: <ObjectId>, waitMinutes: <1..1440> }`, NO `order` field (position in array is the order). `repeatCount` defaults 0, max 5. Policy requires >= 1 step.
- `Service.create({ name, escalationPolicy })` — name is unique.
- `Shift.create({ service, user, startsAt, endsAt })`.
- Acknowledge/resolve via `const incidentService = require('../../src/services/incidentService')`:
  `acknowledge(id, user)` and `resolve(id, user)` — both take a user DOCUMENT (they read `user._id` and `user.role`), both set `nextEscalationAt: null`. acknowledge requires the caller be the assignee or an admin (or nobody assigned). resolve allows any user.
- `Incident` fields: status, isOpen, escalationStep, assignee, nextEscalationAt, alertCount.
- `IncidentEvent` types include 'triggered', 'assigned', 'escalated', 'escalation_exhausted', 'acknowledged', 'resolved'. Fields: incident, type, actor, message, at.
- `runDue(now)` takes an explicit Date and returns a count. Pass explicit times; never sleep/wait.
- Mongoose 9: use `{ returnDocument: 'after' }` not `{ new: true }` if you need an updated doc.

CASES REQUIRED (the user listed these; cover all, grouped in sensible describe blocks):
A. `nextEscalation` as a pure unit (no DB needed — call it directly with a plain object policy):
   1. normal next step: returns exhausted false, step+1, that step's user, and now + that step's waitMinutes
   2. the last step
   3. repeatCount loops back round to the first person (e.g. 2 steps repeatCount 1 → steps 0,1,2,3; step 3 maps to steps[1], step 2 maps to steps[0])
   4. no policy at all (undefined/null) → { exhausted: true }
B. `runDue` against the DB:
   5. one second BEFORE the wait time is up → nothing happens (runDue returns 0, incident unchanged)
   6. at EXACTLY the wait time → escalates to the next user, escalationStep becomes 1, nextEscalationAt pushed forward by THAT step's waitMinutes (not the first step's)
   7. two `runDue` at the same instant via `Promise.all` → escalates exactly once (counts sum to 1, escalationStep is 1 not 2, exactly one 'escalated' event)
   8. acknowledged before the deadline → no escalation
   9. resolved before the deadline → no escalation
   10. after the LAST step with repeatCount 0 → nextEscalationAt becomes null, status stays triggered, assignee unchanged, and an 'escalation_exhausted' event is logged
   11. the timeline gets an 'escalated' event whose message contains the new assignee's NAME

SETUP HINT: a 3-step policy with distinct waitMinutes (e.g. 5/10/15) and three named users makes the arithmetic from a frozen NOW easy to assert, and lets you walk an incident to the last step by calling runDue at successive deadlines. Use a frozen NOW like `new Date('2026-12-17T12:00:00Z')` and assert ISO strings for dates.

IMPORTANT: verify every require path, helper signature and field name against the real files on disk before reporting. Report the full file content plus a short list of anything in the service that looks untestable or buggy to you.
```

<details><summary>Code0 actions (21 tool calls, results omitted)</summary>

- `mcp__fs__list_dir` `server/tests`
- `mcp__fs__list_dir` `server/src`
- `mcp__fs__list_dir` `server/tests/integration`
- `mcp__fs__list_dir` `server/tests/helpers`
- `mcp__fs__list_dir` `server/tests/unit`
- `Read` `server/tests/integration/alerts.test.js`
- `Read` `server/tests/integration/metrics.test.js`
- `Read` `server/tests/helpers/db.js`
- `Read` `server/tests/helpers/users.js`
- `Read` `server/src/services/escalationService.js`
- `Read` `server/src/services/alertService.js`
- `Read` `server/src/services/incidentService.js`
- `Read` `server/src/models/EscalationPolicy.js`
- `Read` `server/src/models/Incident.js`
- `Read` `server/src/models/IncidentEvent.js`
- `Read` `server/src/services/oncallService.js`
- `Read` `server/src/utils/clock.js`
- `Read` `server/src/models/Service.js`
- `Read` `server/tests/integration/incidents.test.js`
- `Read` `server/src/services/postmortemService.js`
- `Read` `server/package.json`

</details>

### Code0's reply

I'll read the real files before drafting.Source matches what you gave. Now the collaborators and models.Everything checks out against the real files (helpers, `makeUser`, `ingest`, `incidentService`, model fields, `oncallService.currentFor` falling back to policy step 0, Mongoose 9). Here's the file.

```js
// Acceptance tests for the escalation worker's service (verifies Code0 activity 4).
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const clock = require('../../src/utils/clock');
const Incident = require('../../src/models/Incident');
const IncidentEvent = require('../../src/models/IncidentEvent');
const Service = require('../../src/models/Service');
const EscalationPolicy = require('../../src/models/EscalationPolicy');
const { ingest } = require('../../src/services/alertService');
const incidentService = require('../../src/services/incidentService');
const { nextEscalation, runDue } = require('../../src/services/escalationService');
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
    (await IncidentEvent.find({ incident: incident._id }).sort({ at: 1, _id: 1 })).map((e) => e.type);

  it('does nothing one second before the wait is up', async () => {
    assert.equal(await runDue(new Date(at(5).getTime() - 1000)), 0);
    const saved = await reload();
    assert.equal(saved.escalationStep, 0);
    assert.equal(String(saved.assignee), alice.id);
    assert.equal(saved.nextEscalationAt.toISOString(), at(5).toISOString());
    assert.deepEqual(await typesOf(), ['triggered', 'assigned'], 'no escalation event');
  });

  it('escalates at exactly the deadline, scheduling the NEXT step\'s wait', async () => {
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
    assert.equal(await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalated' }), 1);
  });

  it('does not escalate an incident acknowledged before the deadline', async () => {
    await incidentService.acknowledge(incident.id, alice);
    assert.equal(await runDue(at(5)), 0);
    const saved = await reload();
    assert.equal(saved.status, 'acknowledged');
    assert.equal(saved.escalationStep, 0);
    assert.equal(String(saved.assignee), alice.id, 'still with whoever acknowledged');
    assert.equal(await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalated' }), 0);
  });

  it('does not escalate an incident resolved before the deadline', async () => {
    await incidentService.resolve(incident.id, bob);
    assert.equal(await runDue(at(5)), 0);
    const saved = await reload();
    assert.equal(saved.status, 'resolved');
    assert.equal(saved.escalationStep, 0);
    assert.equal(await IncidentEvent.countDocuments({ incident: incident._id, type: 'escalated' }), 0);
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
```

Run: `cd server && npm test` (or `node --test --require ./tests/helpers/env.js tests/integration/escalation.test.js`). I could not run it — this session is read-only, no Bash. Every require path, helper signature and field name above was read off disk, but the suite is unverified; the two things most likely to need a tweak on first run are the long `assert.equal(... countDocuments ...)` lines against prettier's 100-column wrap, and `escalated`/`assigned` event ordering if you add an assertion on full timeline order elsewhere.

What I left out: no test for a service whose policy was deleted (same path as case 4, already covered pure), none for the `.limit(100)` backlog, and none for a missing `User` falling back to `'unknown user'` — all reachable only through `runDue` since `escalateOne` isn't exported.

Things in the service worth a second look:

- **Deadline drift.** `nextEscalationAt` is computed from the tick's `now`, not from the deadline that just fired. A worker that runs 90 s late pushes every later step 90 s further out, and the drift accumulates across steps. Basing it on `incident.nextEscalationAt` instead would keep the schedule fixed.
- **Exhaustion doesn't advance `escalationStep`.** The incident stays at the last step forever. Harmless today because `nextEscalationAt: null` ends the loop, but anything that resets `nextEscalationAt` (a future reopen/reassign path) would re-escalate the final step.
- **The event write isn't part of the claim.** `findOneAndUpdate` commits, then `IncidentEvent.create` runs; a crash in between leaves an escalated incident with no timeline entry. Acceptable for an append-only timeline, worth knowing.
- **No 'assigned' event on escalation.** Ingest logs `assigned` when it picks the first assignee, escalation logs only `escalated`. Anything reading the timeline for assignment history sees only the first one.
- **`escalateOne` is unexported**, so per-incident branches are only testable through `runDue`'s query — including the exhausted branch, which costs three sequential runs to reach.
