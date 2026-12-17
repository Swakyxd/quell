# Code0 activity log

One entry per activity, written the same day.

## Activity 1: Generate the Service, ApiKey, EscalationPolicy and Shift models

1. **Task and goal:** Create the four configuration models (Service, ApiKey, EscalationPolicy, Shift) from my data-model spec, following the conventions of the existing `User` model, so Phase 2 could build its routes on them.
2. **Code0 feature and prompt used:** Planned mode. I gave Code0 the exact fields, types, limits, indexes and rules for each model (e.g. `keyHash` hidden with `select: false`, a policy needs at least one step, `endsAt` after `startsAt`), told it to only create these 4 files, and warned it that Mongoose 9 removed `next()` in hooks. Prompt in the screenshots below.
3. **What Code0 produced:** The 4 model files in `server/src/models/`. Fields, defaults, limits, the `unique` flags, the hidden `keyHash` (also stripped in `toJSON`) and the `{ service, startsAt }` shift index all matched the spec.
4. **What I changed or rejected, and why:** 
   - **Shift `endsAt` validator (main finding, bug #1):** it reads `this.startsAt`, but in an update query `this` is the Query, not the document, so **every** shift update was rejected, even a valid one (17:00 → 20:00). Code0 did flag this in its reply, but said the validator would simply *not run* on `findOneAndUpdate`; in fact, with `runValidators` (which the API uses for its other updates) it runs and rejects every update, which is worse than skipping. Decision: shifts are immutable (change = delete + create), with a comment explaining why; the API has no shift update route anyway.
   - **Removed `steps[].order`:** not required, and it duplicated the step's position in the array, so the two could drift apart.
   - **Added `index: true` on `ApiKey.service`:** listing a service's keys would otherwise scan the whole collection.
5. **How I verified it:** Wrote 6 tests in `server/tests/integration/models.test.js` (defaults, unique service name, `keyHash` hidden in queries and JSON, policy steps validation, `endsAt` validation, the shift index exists) on an in-memory MongoDB. Proved the validator bug with a throwaway test where a valid shift update was rejected. 18/18 tests and lint passed after the fixes.
6. **Final outcome and commit:** Accepted after 3 fixes. Commit `1f3d288` *feat(models): service, api key, escalation policy and shift models*.
7. **Screenshots:**
   - Prompt: ![Activity 1 prompt, part 1](screenshots/code0-activity-1-prompt-a.png) ![Activity 1 prompt, part 2](screenshots/code0-activity-1-prompt-b.png)
   - Code0's full reply and every action it took: [code0-transcripts/activity-1.md](code0-transcripts/activity-1.md) (exported from Code0's local session history)

## Activity 2: Implement alert ingestion and deduplication (alertService.ingest)

1. **Task and goal:** Implement `ingest()` in `alertService.js`, the core of the app: group duplicate alerts into one open incident, create a new assigned incident with escalation scheduled otherwise, and stay correct when identical alerts arrive at the same instant.
2. **Code0 feature and prompt used:** Planned mode. Before asking Code0, I wrote the models, the route, the API-key middleware and 13 acceptance tests (10 failing on purpose against an empty `ingest()`). The prompt explained the problem, the atomic `findOneAndUpdate` + `$inc` approach, the unique partial index and the `11000` retry, and asked it to only edit `alertService.js` and make the tests pass.
3. **What Code0 produced:** A complete `ingest()`: fingerprint, an atomic `findOneAndUpdate` with `$inc` to join an open incident, otherwise create an incident assigned to the current on-call user with `nextEscalationAt` from the policy's first step, `triggered`/`assigned` timeline events, and a catch of the `11000` duplicate-key error that retries the update once. It matched on `isOpen` (not `status`), used the test clock, and did not log an event per grouped alert.
4. **What I changed or rejected, and why:** 
   - **Kept the logic as written.** It avoids the "find, then create" race and makes the database do the counting.
   - **Corrected one comment (bug #3):** Code0 said the retry was "guaranteed" to find the winning incident. It isn't if that incident is resolved in the tiny gap between create and retry; that rare case now surfaces as a retryable error.
   - **Noted, not changed:** the service is loaded twice when creating an incident (one extra query), and the writes are not in a transaction (listed under Known limitations).
5. **How I verified it:** 
   - All 13 ingest tests pass, including *"20 identical alerts IN PARALLEL → exactly 1 incident with alertCount 20"*; 46/46 overall, lint clean.
   - Mutation checks: instrumented the retry branch and saw it run 19 times out of 20 (so the race really happens in the test); removing the `11000` retry or the unique index makes the parallel test fail.
   - On Atlas: the simulator's 50 alerts became 3 incidents (25/15/10), each assigned to the on-call user.
6. **Final outcome and commit:** Code0's implementation shipped with one comment corrected. Commit `28b24ba` *feat(alerts): alert ingestion with race-safe deduplication*.
7. **Screenshots:**
   - Prompt: ![Activity 2 prompt, part 1](screenshots/code0-activity-2-prompt-a.png) ![Activity 2 prompt, part 2](screenshots/code0-activity-2-prompt-b.png)
   - Code0's full reply and every action it took: [code0-transcripts/activity-2.md](code0-transcripts/activity-2.md) (exported from Code0's local session history)

## Activity 3: Generate escalation tests (Test Writer)

1. **Task and goal:** Get an independent test suite for the escalation worker (timing, repeats, exhaustion, concurrency), written by Code0 against code I had written, then check that those tests would actually catch bugs.
2. **Code0 feature and prompt used:** Test Writer. The prompt described the escalation rules, the helpers to use (in-memory DB, frozen `clock.now`, `ingest()` to create real incidents, `runDue(now)` with explicit times) and the cases I cared about most: pure `nextEscalation`, nothing one second early, escalation exactly at the deadline, two workers at once, acknowledge/resolve stops it, exhaustion, the timeline event.
3. **What Code0 produced:** `server/tests/integration/escalation.test.js` with 11 tests (4 for the pure `nextEscalation`, 7 for `runDue`). Code0 wrote the file to `/tmp` first, then copied it into the project and ran Prettier and ESLint on it before running the suite (it asked for permission for that command). All passed.
4. **What I changed or rejected, and why:**
   - Kept all of Code0's tests.
   - Added one test by hand: *"a slow worker holding a stale copy cannot escalate the incident again"* (`tests/integration/escalation.test.js`), because Break 1 below showed Code0's tests missed that case. Exported `escalateOne` so the test can replay a stale copy.
5. **How I verified it:** I broke the code on purpose and checked whether the tests noticed.
   - **Break 1 (removed the `escalationStep` guard from the claim filter):** all 77 tests still passed. Code0's "two workers at once" test didn't catch it, because the `nextEscalationAt` filter already blocks that case. The step guard protects a different case, a slow worker acting on a stale copy, which Code0's tests never set up. → added a test for it. With Break 1 applied, the new test fails; with the guard restored, all 78 tests pass.
   - **Break 2 (`next >= total` → `next > total`):** caught. 3 of Code0's tests failed: *"is exhausted after the last step when there is no repeat"* (got step 3 → Alice instead of exhausted), *"repeatCount loops back round to the first person"* (got step 4 instead of exhausted) and *"stops after the last step and records escalation_exhausted"* (an extra escalation was scheduled for 12:35 instead of null). The off-by-one would have paged the first person again after the policy should have stopped. Reverted; 78/78 pass.
6. **Final outcome and commit:** Code0's 11 tests kept, plus my stale-worker test; Break 2 confirmed they catch off-by-one errors. Commit `b9d3555` *test(escalation): Code0 Test Writer escalation tests + stale-worker case*.
7. **Screenshots:**
   - Prompt: ![Activity 3 prompt, part 1](screenshots/code0-activity-3-prompt-a.png) ![Activity 3 prompt, part 2](screenshots/code0-activity-3-prompt-b.png)
   - Code0's full reply and every action it took: [code0-transcripts/activity-3.md](code0-transcripts/activity-3.md) (exported from Code0's local session history)

## Activity 4: Find and fix a real bug (Bug Hunter)

1. **Task and goal:** Find and fix a real bug seen while testing: an unacknowledged checkout-web incident "escalated" from Bob to Bob, so nobody new was paged.
2. **Code0 feature and prompt used:** Bug Hunter. I described the symptom and the policy (Alice → Bob → Carol), pointed to the reproduction test I had written first (marked `todo`), asked Code0 to trace how the first assignee is chosen and how escalation picks the next person, explain why, and fix it without breaking repeatCount, exhaustion or the double-escalation claim.
3. **What Code0 produced:** The explanation: the first assignee comes from the on-call **shift** (Bob), but the escalation step counter indexes the **policy**, where the incident still sits at step 0 (Alice), so "step 0 + 1" lands on Bob again. The fix: `nextEscalation` takes the current assignee and skips forward past steps held by that person; `escalateOne` passes the assignee in. Code0 removed the `todo` and ran the suite: 79/79.
4. **What I changed or rejected, and why:** Accepted the fix. Later, in its own follow-up pass (Activity 5), Code0 pointed out that the skip makes a single-person policy with `repeatCount` stop instead of re-paging that person. I kept that on purpose (re-paging the same person in-app just recreates this bug's symptom) and documented it.
5. **How I verified it:**
   - Reproduced first with *"never escalates to the person who is already assigned"* in `server/tests/integration/escalation.test.js` (failed before the fix: the incident stayed assigned to Bob).
   - After Code0's fix: 79/79 tests pass, including the reproduction test and all earlier escalation tests (repeatCount, exhaustion, the two-worker and stale-worker claims).
   - Added 5 edge-case tests Code0 didn't write: the skip uses the landing step's own wait; no assignee means nothing is skipped; a policy where every remaining step is the assignee exhausts; a person listed twice is only skipped while they hold the incident; ObjectIds are compared by value. All pass (84/84).
6. **Final outcome and commit:** Bug #9 fixed by Code0 and verified; 5 edge-case tests added by me. Commits `d64d293` (reproduction test + Code0's fix) and `dc03f2a` (edge-case tests).
7. **Screenshots:**
   - Prompt: ![Activity 4 prompt](screenshots/code0-activity-4-prompt.png)
   - Code0's full reply and every action it took: [code0-transcripts/activity-4.md](code0-transcripts/activity-4.md) (exported from Code0's local session history)

## Activity 5: Security review and PR review (Security Reviewer, PR Reviewer)

1. **Task and goal:** Have Code0 review the finished app before deployment: a security review of authentication and API keys, then a PR-style review of the frontend and the escalation fix. Then decide on every finding instead of applying them blindly.
2. **Code0 feature and prompt used:** Security Reviewer, then PR Reviewer. Both prompts named the files to read and what to look for (hashing, JWT, API key storage and revocation, role checks, rate limiting, CORS, data leaks; bugs, unclear code, conventions) and asked for findings only, no code changes, so I could triage them first.
3. **What Code0 produced:** Security Reviewer: 9 findings (1 critical, 2 high, 1 medium, 5 low), a reasoned answer on localStorage, and a "checked and clean" list. Code0 then did its own follow-up pass (3 findings, including one about its own Activity 4 fix). PR Reviewer: 13 findings with a verdict of "merge after #1, #2 and #3", plus 2 suspected bugs it checked and ruled out.
4. **What I changed or rejected, and why:**

   | # | Finding | Decision | Reason / change |
   | --- | --- | --- | --- |
   | 1 | Demo admin password hardcoded in `seed.js` and seeded into Atlas | Applied | `seed.js` reads `SEED_PASSWORD` and refuses to run without it; the old password is treated as burned (it stays in Git history); the live DB is re-seeded with a private password |
   | 1b | *Missed by Code0:* the login page itself displayed `admin@quell.dev / Password123!` | Applied | Hint removed from `AuthForm.jsx` (Code0 was only pointed at 2 frontend files) |
   | 2 | Open self-signup | Rejected | Registration is a required, demonstrated feature; listed under Known limitations (a real deployment would restrict it to the company's email domain). The new auth rate limit also covers register |
   | 3 | No login rate limit | Applied | `authLimit`: 10 failed attempts per IP + email per 15 min; successful logins don't count |
   | 4 | Alert limiter keyed on the attacker-chosen `x-api-key` | Applied, differently | Code0's fix (fall back to IP when the header is missing) still lets random keys bypass it. Now: an IP limit **before** the key check + a per-service limit **after** it. Code0 also missed that behind Render's proxy every client shares one IP unless Express trusts the proxy, so added `TRUST_PROXY` |
   | 5 | `JWT_SECRET` minimum 16 chars | Applied | `.min(32)`; `.env.example` now says `openssl rand -hex 32` |
   | 6 | Register reveals existing emails (409) | Rejected | Hiding it needs email verification, which the app doesn't have; enumeration is slowed by the rate limit from #3 |
   | 7 | `jwt.verify` doesn't pin the algorithm | Applied | `{ algorithms: ['HS256'] }` |
   | 8 | No server-side token revocation | Deferred | Known limitation; 1-day expiry is acceptable for this scope (Code0 agreed) |
   | 9 | No CSP on the client | Applied at deployment | CSP in `client/vercel.json` (`script-src 'self'`, `connect-src` limited to the API host); production build loaded in Chrome under the policy with no violations |
   | — | JWT in localStorage | Agreed: keep | No XSS sink (`innerHTML`, `eval`) anywhere and React escapes alert text; cookies would add CSRF |

   **Code0's own follow-up pass** (before the PR Reviewer finished):

   | Finding | Decision | Reason / change |
   | --- | --- | --- |
   | Its own Activity 4 fix makes a single-person policy with `repeatCount` (e.g. Bob only, ×3) stop at the first deadline instead of re-paging Bob | Kept as is (deliberate) | Quell only notifies in-app, so "re-paging" the same person just adds another "escalated to Bob" line, which is exactly bug #9's symptom. My edge-case test *"is exhausted when every remaining step is the assignee"* pins this on purpose. Re-notifying the same person belongs with real SMS/push notifications (Future work) |
   | Post-mortem editor keeps incident A's text when navigating to B's post-mortem; saving writes it onto B | Applied | `key={id}` on the editor. Wrote `Postmortem.test.jsx` first: it failed with B's page showing `"A: disk full (edited)"`, passes after the fix (bug #11) |
   | Login error message survives switching to Register | Applied | `key` on each `AuthForm` route |
   | Two suspected bugs (revoke cache refresh, on-call hook guard) | Code0 itself ruled them out | I checked both call sites; agree |

   **PR Reviewer** (13 findings, verdict "merge after #1, #2, #3"):

   | # | Finding | Decision | Reason / change |
   | --- | --- | --- | --- |
   | 1 | A failed background poll replaces the whole page with an error card | Applied | `error && !data` on Incidents, Incident detail, Dashboard, Services; the list shows "Couldn't refresh, showing last data". New test keeps the incident visible after a failed refresh; it fails if the fix is reverted |
   | 2 | A failed on-call lookup shows "⚠ Nobody on call" | Applied | Own error arm: "Couldn't load" |
   | 3 | Post-mortem editor carries text between incidents | Already fixed | Same as the follow-up pass above (bug #11) |
   | 4 | Single-person policy no longer repeats | Kept, documented | Decision above; added a "Deliberate:" comment in `escalationService.js` as the reviewer asked |
   | 5 | Copy-key button fails silently (key shown only once) | Applied | Clipboard failure now says "copy it by hand"; key text is `select-all` |
   | 6 | Login error survives Login ↔ Register | Already fixed | `key` per route |
   | 7 | JSDoc says `steps × (repeatCount+1)` pages | Applied | Now described as an upper bound; assignee's steps are skipped |
   | 8 | Wrong reason in a code comment (`.equals(null)` doesn't throw) | Applied | Comment corrected |
   | 9 | `useIncidents` returns the envelope, unlike other hooks; `clean` used before defined | Applied | Comment explains why; `clean` moved to the top |
   | 10 | E2E script reports expected 4xx as problems and always exits 0 | Applied | Only 5xx, page errors and unexpected console errors count; any problem sets exit code 1 |
   | 11 | No `ponytail:` shortcut markers in the client | Rejected | The deliberate shortcuts (10 s polling, 50-alert cap, localStorage JWT) are listed once in the README's Known limitations instead of scattered comments |
   | 12 | CI cache path may not match where the MongoDB binary downloads | Applied | `MONGOMS_DOWNLOAD_DIR` set in the job, cache path matches it, so it's right either way |
   | 13 | `api/client.js` (every request, the 401 → logout handshake) is untested | Applied | New `client.test.jsx`: JWT header, error shape, 401 with token fires logout, 401 without token doesn't, network error never logs out (bug #5), 204 |

   ⚠️ Code0's reviewer opened `server/.env` (Atlas password, JWT secret) during the review. Nothing was committed, but I rotated the Atlas database password (local `.env` and Render updated), and production uses its own JWT secret generated by Render.
5. **How I verified it:**
   - New test *"blocks the 11th failed attempt for an email, but not other emails"* (10 × 401, then 429; another email still 401).
   - All 85 server tests and 15 client tests pass (after both reviews); lint and build clean; `npm run seed` without `SEED_PASSWORD` exits with an error.
   - `grep -r Password123` finds no admin credential in code or docs.
6. **Final outcome and commit:** Security hardening applied before deployment; bug #11 fixed with a regression test; 3 findings rejected with reasons, 1 deferred. Commits `dc03f2a` *fix(security): apply Code0 security review + post-mortem editor reset* and `0e15616` *fix(client): apply Code0 PR review*.
7. **Screenshots:**
   - Security Reviewer prompt: ![Security review prompt](screenshots/code0-activity-5-security-prompt.png)
   - PR Reviewer prompt: ![PR review prompt](screenshots/code0-activity-5-pr-prompt.png)
   - Code0's full reply and every action it took: [code0-transcripts/activity-5.md](code0-transcripts/activity-5.md) (exported from Code0's local session history)
