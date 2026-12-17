# Activity 4: Escalation bug (Bug Hunter)

> Exported from Code0's local session history (`frigga.code0/agent-sessions`). Prompts and Code0's replies are verbatim; tool *results* are omitted and anything resembling a secret is redacted.

### Prompt

```text
I've got a bug in the escalation logic and I'd like help finding the root cause.

What happens: on our checkout-web service, Bob was on call, so a new incident got assigned to Bob. He didn't acknowledge it within 5 minutes, so the worker escalated it... to Bob again. The timeline literally says "escalated to Bob Singh". So nobody new gets paged, which defeats the point of escalation.

The escalation policy is Alice (5 min) → Bob (10 min) → Carol (15 min).

There's a test that reproduces it: "never escalates to the person who is already assigned" at the bottom of server/tests/integration/escalation.test.js. It's marked todo for now.

Can you trace how an incident gets its first assignee (server/src/services/alertService.js, server/src/services/oncallService.js) and how escalation picks the next person (nextEscalation and escalateOne in server/src/services/escalationService.js), and explain why this happens?

Then please fix it so escalation always moves to someone other than the current assignee, keeping the existing behaviour otherwise (repeatCount, exhaustion, and the claim that stops two workers escalating twice). Remove the todo option from that test once it passes, and run cd server && npm test to make sure all 79 tests pass.
```

<details><summary>Code0 actions (13 tool calls, results omitted)</summary>

- `Read` `server/src/services/escalationService.js`
- `Bash` `cd server && grep -n "todo\|never escalates to the person" tests/integration/escalation.test.js`
- `Read` `server/tests/integration/escalation.test.js`
- `Bash` `node --test --require ./tests/helpers/env.js tests/integration/escalation.test.js 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | grep -A 22 "escalation hands off"`
- `Edit` `server/src/services/escalationService.js`
- `Edit` `server/src/services/escalationService.js`
- `Edit` `server/tests/integration/escalation.test.js`
- `Read` `server/tests/integration/escalation.test.js`
- `Edit` `server/tests/integration/escalation.test.js`
- `Bash` `npx prettier --write tests/integration/escalation.test.js src/services/escalationService.js && npx eslint tests/integration/escalation.test.js src/services/esca`
- `Bash` `npm test 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | tail -12`
- `Bash` `npm test 2>&1 | grep -Ev "MONGOOSE|trace-warnings" | grep -A 3 "hands off"; echo "--- lint ---"; npm run lint 2>&1 | tail -3`
- `mcp__code0-agent__memory_append` 

</details>

### Code0's reply

Let me read the current state of the service and the failing test.Root cause is clear from the trace. Let me confirm it empirically before changing anything.Confirmed — the `todo` test fails exactly as reported. Here's the trace, then the fix.

**How the first assignee is chosen** (`alertService.js` → `oncallService.js`): `ingest` calls `currentFor(serviceId, now)`, which returns the **active shift's** user first (`oncallService.js:48-53`), and only falls back to policy step 0 if there's no shift. On checkout-web, Bob had the shift, so Bob got assigned.

**But** `ingest` then hardcodes `escalationStep: 0` and `nextEscalationAt = now + steps[0].waitMinutes` — Alice's 5 minutes. (That 5-minute wait in your report is itself the tell: it's Alice's number, not Bob's.)

**How escalation picks the next person** (`nextEscalation`, `escalationService.js:16-18`): `next = step + 1`, then `steps[next % steps.length]`. From step 0 that is `steps[1]` — Bob.

So the root cause is that **`escalationStep` is an index into the policy, but the assignee isn't.** `ingest` sets the two from different sources, and they disagree whenever the on-call person isn't policy step 0. The step counter claims "we're at Alice" while the page actually went to Bob, so step+1 walks straight onto Bob. Nothing in the old code ever compared the step's user against who was already holding the incident.

The fix puts that comparison in `nextEscalation`, where the step choice is made:Now removing the `todo` option from the test:**79/79 pass, todo 0, lint clean.** I diagnosed and fixed this myself rather than handing it to the bug-hunter — reading the four files you named gave the whole chain, so a second pass would have re-derived it.

## Why it happened

The trace is in my message above, but the one-line version: **`escalationStep` indexes the policy; the assignee doesn't.** `ingest` takes the assignee from the shift (Bob) but hardcodes `escalationStep: 0` and `steps[0].waitMinutes` (Alice's 5 min), so the counter said "we're at Alice" while the page went to Bob — and `step + 1` walked onto `steps[1]`, Bob. The 5-minute wait in your report is Alice's number, which is the same bug showing through the timing.

## The fix

`nextEscalation` now takes the current assignee and walks forward to the first step held by someone else (`escalationService.js:13`), and `escalateOne` passes `incident.assignee` in. The loop replaces the single `step + 1`, so:

- **repeatCount** — `total` and the `% steps.length` wrap are untouched; skipping just consumes from the same budget.
- **exhaustion** — falling out of the loop returns `{ exhausted: true }`, so a policy where every remaining step is the assignee exhausts instead of looping.
- **the claim** — `escalateOne` still filters on the `escalationStep` it read and writes `next.step`, which the skip advances monotonically. Your hand-added stale-worker test still passes.

The 4th argument defaults to `null`, so the four pure `nextEscalation` tests that pass three arguments behave exactly as before. I also tightened the bug test to assert the assignee *is* Carol, not merely "not Bob" — otherwise it would pass if escalation assigned nobody.

**One consequence to be aware of:** Alice never gets paged in your scenario. The incident goes Bob → Carol, because `escalationStep` started at 0 meaning "step 0 is already done". If you'd rather Alice were next, that's a different fix — making `ingest` set `escalationStep` to the policy index of whoever is actually on call. I didn't do that, because it also moves the first deadline from Alice's 5 minutes to Bob's 10, changing the timing you reported. Worth a decision; say the word and it's a small change.

Skipped: no change to `ingest`, so the step/assignee inconsistency itself remains (now harmless — the guard catches its effect). The four findings I reported last time on this service are still open.
