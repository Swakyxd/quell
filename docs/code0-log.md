# Code0 activity log

One entry per activity, written the same day.

## Activity 1: Generate the Service, ApiKey, EscalationPolicy and Shift models

1. **Task and goal:**
2. **Code0 feature and prompt used:**
3. **What Code0 produced:**
4. **What I changed or rejected, and why:**
5. **How I verified it:**
6. **Final outcome and commit:**
7. **Screenshots:**
   - Prompt: ![Activity 1 prompt, part 1](screenshots/code0-activity-1-prompt-a.png) ![Activity 1 prompt, part 2](screenshots/code0-activity-1-prompt-b.png)
   - Code0's response: _to add_ (`screenshots/code0-activity-1-result.png`)

## Activity 2: Implement alert ingestion and deduplication (alertService.ingest)

1. **Task and goal:**
2. **Code0 feature and prompt used:**
3. **What Code0 produced:**
4. **What I changed or rejected, and why:**
5. **How I verified it:**
6. **Final outcome and commit:**
7. **Screenshots:**
   - Prompt: ![Activity 2 prompt, part 1](screenshots/code0-activity-2-prompt-a.png) ![Activity 2 prompt, part 2](screenshots/code0-activity-2-prompt-b.png)
   - Code0's response: _to add_ (`screenshots/code0-activity-2-result.png`)

## Activity 3: Generate escalation tests (Test Writer)

1. **Task and goal:**
2. **Code0 feature and prompt used:**
3. **What Code0 produced:**
4. **What I changed or rejected, and why:**
   - Kept all of Code0's tests.
   - Added one test by hand: *"a slow worker holding a stale copy cannot escalate the incident again"* (`tests/integration/escalation.test.js`), because Break 1 below showed Code0's tests missed that case. Exported `escalateOne` so the test can replay a stale copy.
5. **How I verified it:** I broke the code on purpose and checked whether the tests noticed.
   - **Break 1 (removed the `escalationStep` guard from the claim filter):** all 77 tests still passed. Code0's "two workers at once" test didn't catch it, because the `nextEscalationAt` filter already blocks that case. The step guard protects a different case, a slow worker acting on a stale copy, which Code0's tests never set up. → added a test for it. With Break 1 applied, the new test fails; with the guard restored, all 78 tests pass.
   - **Break 2 (`next >= total` → `next > total`):** caught. 3 of Code0's tests failed: *"is exhausted after the last step when there is no repeat"* (got step 3 → Alice instead of exhausted), *"repeatCount loops back round to the first person"* (got step 4 instead of exhausted) and *"stops after the last step and records escalation_exhausted"* (an extra escalation was scheduled for 12:35 instead of null). The off-by-one would have paged the first person again after the policy should have stopped. Reverted; 78/78 pass.
6. **Final outcome and commit:**
7. **Screenshots:**
   - Prompt: ![Activity 3 prompt, part 1](screenshots/code0-activity-3-prompt-a.png) ![Activity 3 prompt, part 2](screenshots/code0-activity-3-prompt-b.png)
   - Code0's response: _to add_ (`screenshots/code0-activity-3-result.png`)

## Activity 4: Find and fix a real bug (Bug Hunter)

1. **Task and goal:**
2. **Code0 feature and prompt used:**
3. **What Code0 produced:**
4. **What I changed or rejected, and why:**
5. **How I verified it:**
   - Reproduced first with *"never escalates to the person who is already assigned"* in `server/tests/integration/escalation.test.js` (failed before the fix: the incident stayed assigned to Bob).
   - After Code0's fix: 79/79 tests pass, including the reproduction test and all earlier escalation tests (repeatCount, exhaustion, the two-worker and stale-worker claims).
   - Added 5 edge-case tests Code0 didn't write: the skip uses the landing step's own wait; no assignee means nothing is skipped; a policy where every remaining step is the assignee exhausts; a person listed twice is only skipped while they hold the incident; ObjectIds are compared by value. All pass (84/84).
6. **Final outcome and commit:**
7. **Screenshots:**
   - Prompt: ![Activity 4 prompt](screenshots/code0-activity-4-prompt.png)
   - Code0's response: _to add_ (`screenshots/code0-activity-4-result.png`)

## Activity 5: Security review and PR review (Security Reviewer, PR Reviewer)

1. **Task and goal:**
2. **Code0 feature and prompt used:**
3. **What Code0 produced:** Security Reviewer: 9 findings (1 critical, 2 high, 1 medium, 5 low), a reasoned answer on localStorage, and a "checked and clean" list.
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

   ⚠️ Code0's reviewer opened `server/.env` (Atlas password, JWT secret) during the review. Nothing was committed, but I'm rotating the Atlas password and using a new JWT secret in production (Phase 7: update this line when done).
5. **How I verified it:**
   - New test *"blocks the 11th failed attempt for an email, but not other emails"* (10 × 401, then 429; another email still 401).
   - All 85 server tests and 15 client tests pass (after both reviews); lint and build clean; `npm run seed` without `SEED_PASSWORD` exits with an error.
   - `grep -r Password123` finds no admin credential in code or docs.
6. **Final outcome and commit:**
7. **Screenshots:**
   - Security Reviewer prompt: ![Security review prompt](screenshots/code0-activity-5-security-prompt.png)
   - PR Reviewer prompt: ![PR review prompt](screenshots/code0-activity-5-pr-prompt.png)
   - Code0's findings: _to add_ (`screenshots/code0-activity-5-security-result.png`, `screenshots/code0-activity-5-pr-result.png`)
