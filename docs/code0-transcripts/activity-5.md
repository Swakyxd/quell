# Activity 5: Security review and PR review

> Exported from Code0's local session history (`frigga.code0/agent-sessions`). Prompts and Code0's replies are verbatim; tool *results* are omitted and anything resembling a secret is redacted.

### Prompt

```text
Could you do a security review of the authentication and API key code? This app ingests alerts from monitoring tools and has two kinds of callers: people who log in with a JWT, and machines that send alerts with an x-api-key header.

Files to look at: server/src/services/authService.js, server/src/middlewares/auth.js, server/src/middlewares/apiKeyAuth.js, server/src/services/serviceService.js (createApiKey, revokeApiKey), server/src/middlewares/rateLimit.js, server/src/app.js, server/src/config/env.js, and on the frontend client/src/api/client.js and client/src/context/AuthContext.jsx.

Things I'd especially like checked: password hashing, JWT handling and expiry, how API keys are generated, stored (only a SHA-256 hash) and compared, whether revoked keys are really rejected, role checks on admin routes, rate limiting, CORS and headers, and anything that leaks sensitive data in responses or logs. I know the JWT lives in localStorage; tell me if you think that's a real problem for this app.

Please list findings with severity and a suggested fix, but don't change any code yet. I want to go through them first.
```

<details><summary>Code0 actions (13 tool calls, results omitted)</summary>

- `mcp__code0-agent__spawn_agent` 
- `Read` `server/src/services/authService.js`
- `Read` `server/src/middlewares/auth.js`
- `Read` `server/src/middlewares/apiKeyAuth.js`
- `Read` `server/src/config/env.js`
- `Read` `server/src/app.js`
- `Read` `server/src/middlewares/rateLimit.js`
- `Bash` `cd server && for f in src/routes/*.js; do echo "=== $f ==="; cat "$f"; done`
- `Bash` `echo "=== errorHandler ==="; cat src/middlewares/errorHandler.js; echo "=== validators/auth ==="; cat src/validators/auth.js; echo "=== validate ==="; cat src/m`
- `Read` `client/src/api/client.js`
- `Read` `client/src/context/AuthContext.jsx`
- `Bash` `echo "=== serviceController (api key parts) ==="; sed -n '1,200p' src/controllers/serviceController.js | grep -n "ApiKey\|key" ; echo "=== deps ==="; node -e "c`
- `Bash` `cd client && echo "=== dangerouslySetInnerHTML / innerHTML / eval ==="; grep -rn "dangerouslySetInnerHTML\|innerHTML\|eval(\|new Function" src/ || echo "none"; `

</details>

### Code0's reply

This is the security-reviewer's job. Let me hand it over, then read the same files myself so I can verify what comes back.Now reading the same files myself so I can verify its findings:I've completed my own independent pass over all nine files plus the routes, error handler, validators and both `package.json`s. Rather than report twice, I'll hold the writeup until the Security Reviewer's cross-check lands so you get one merged list.

Two things I checked that shape the headline answer:

**On localStorage** — I grepped the client for XSS sinks: no `dangerouslySetInnerHTML`, no `innerHTML`, no `eval`, no `new Function`. Dependency tree is four packages (React 19, react-router, react-query), all mainstream. React escapes by default, and the free-text post-mortem fields are rendered as text. So there is no plausible XSS path in the current code, which makes the localStorage choice defensible here — I'll give you the full reasoning with the findings.

**The finding I'd flag first isn't on your list** — `POST /api/auth/register` (`server/src/routes/auth.js:6`) has no auth and no rate limit, so anyone who can reach the API can self-register a responder account and then read every incident, service, shift and metric, and acknowledge or resolve incidents. Worth deciding whether that's intentional for the demo.

Waiting on the Security Reviewer; I'll merge, verify each finding against the code, and drop anything that doesn't hold up.

### Prompt

```text
Results from a helper: Security review of the authentication and API-key code in "…
```

<details><summary>Code0 actions (8 tool calls, results omitted)</summary>

- `Bash` `cd "~/Library/Application Support/Code/User/globalStorage/frigga.code0/agent-sessions" && node -e " const fs=require('fs'); const lines=fs.rea`
- `Bash` `grep -n "^## \|^# \|^**Severity" /tmp/sec.txt | head -40`
- `Read` `/tmp/sec.txt`
- `Bash` `cd server && echo "=== duplicate-email test ==="; grep -n -A 8 "duplicate email" tests/integration/auth.test.js; echo "=== .env.example (committed) ==="; cat .e`
- `Bash` `grep -n "DEMO_PASSWORD" scripts/seed.js; echo "---"; grep -rn "demo-keys\|\.demo-keys" scripts/seed.js .gitignore ../.gitignore 2>/dev/null`
- `Bash` `cd ~/Documents/frigga-cloud-project && git ls-files server/scripts/seed.js && echo "--- tracked, in git history ---" && git log --oneline -1 -`
- `Bash` `sed -n '66,84p' docs/PHASES.md`
- `mcp__code0-agent__memory_append` 

</details>

### Code0's reply

Report got cut at finding 6. Pulling the rest from the transcript.Now let me verify the claims I hadn't independently checked.**No code changed.** I asked the Security Reviewer for an independent pass and did my own over the same files; findings below are merged, and I verified every one against the code. Its full report is beside this answer.

The headline is something neither your list nor the reviewer's first pass put at the top, and it outranks everything else.

---

## Critical

**1. A known admin password is committed, and the live database is already seeded with it**
`server/scripts/seed.js:15` · `docs/PHASES.md:40`

```js
const DEMO_PASSWORD = 'Password123!';   // seeds admin@quell.dev with role 'admin'
```

Both the password and the account list are in tracked files (`git ls-files` confirms; committed in `1d9afa7`). `docs/PHASES.md:40` records *"✅ Done: Atlas seeded (demo logins `*@quell.dev` / `Password123!`)"*. So `admin@quell.dev` / `Password123!` is a working admin credential on your Atlas database, published in the repo.

This isn't a brute-force risk, it's a disclosed credential. Phase 7 (Render + Vercel) is still pending, which is the only reason it isn't already exploitable from the internet — so there's a clean window to fix it. **Fix before deploying:** change the admin password on the seeded Atlas DB, and make `seed.js` read the password from an env var (fail fast if unset) rather than hardcoding one. If the repo goes public for submission, treat `Password123!` as burned regardless.

## High

**2. Open unauthenticated self-signup** — `server/src/routes/auth.js:6`
Anyone reaching the API can `POST /api/auth/register` and immediately hold a responder JWT. Responder is not low-privilege here: it reads the full service inventory, the on-call rota, every incident and timeline, and can **acknowledge or resolve live incidents** — silencing a real page. The role boundary was clearly thought about (`authService.js:10` comments that admins only come from the seed); the registration boundary wasn't. *Fix:* restrict to an email domain in `validators/auth.js`, or remove the route and create users via seed/an admin-only endpoint.

**3. No rate limit or lockout on login** — `server/src/routes/auth.js:7`
`alertRateLimit` is the only limiter in the codebase and it's only on `POST /api/alerts`. No failed-attempt counter on `User`, no lockout, 8-character minimum with no complexity rule, and predictable seeded emails (`admin@quell.dev`). bcrypt cost 10 is the sole brake, and it's also a CPU-exhaustion vector. *Fix:* a second limiter keyed on IP + email, ~10 per 15 min, on `/login` and `/register`.

## Medium

**4. The alert limiter is keyed on an attacker-chosen header** — `server/src/middlewares/rateLimit.js:8`

```js
keyGenerator: (req) => req.get('x-api-key') || 'anonymous',
```

The client picks its own bucket, and the limiter runs *before* `apiKeyAuth` (`routes/alerts.js:8`), so the header is unvalidated at that point. A fresh random `x-api-key` per request means a fresh empty 600/min bucket every time — unlimited unauthenticated requests, each costing a SHA-256 and an indexed DB round-trip before the 401. An *honest* noisy sender is still limited correctly, which is what the comment targets. Same file: the default in-memory store means counters are per-process, so the limit multiplies across instances. *Fix:* fall back to `ipKeyGenerator(req)` instead of the literal `'anonymous'`, plus a tighter IP-keyed limiter in front.

## Low

**5. `JWT_SECRET` minimum is 16 chars** — `server/src/config/env.js:8`, with `.env.example:5` suggesting `change-me-to-a-long-random-string` — 33 characters, entirely guessable, and it passes validation. The DB lookup in `auth.js:18` is no defence: a forged token for a real admin's `sub` resolves to a real admin. *Fix:* `.min(32)`, and change the example to `openssl rand -hex 32`. (The reviewer inspected your actual `server/.env` to check the configured value. I haven't, and I'd rather not — the finding is about the validator, not your current secret.)

**6. Register leaks which emails exist** — `errorHandler.js:16-21` turns the duplicate-key error into `409 "Duplicate value for email"`. `login` is carefully written to avoid exactly this (`authService.js:17-22`), so register undermines it. Your test at `auth.test.js:45` pins the current behaviour, so this is a deliberate-looking choice to revisit. Minor alone; it supplies the account list for finding 3.

**7. `jwt.verify` doesn't pin the algorithm** — `auth.js:13`. No exploit today: jsonwebtoken v9 rejects `alg: none` when a secret is supplied, and RS256→HS256 confusion needs a published public key, which you don't have. It becomes an auth bypass only if someone later moves to asymmetric keys. *Fix:* `{ algorithms: ['HS256'] }`.

**8. No server-side revocation** — a stolen token stays valid until `exp` (1 day); logout is client-side only. For an internal tool with a 1-day expiry this is a defensible deferral — just a conscious one. A `tokensValidFrom` on `User` compared to `payload.iat` is the cheap kill switch.

**9. No CSP on the client** — `client/index.html`. `helmet()` sets CSP on JSON API responses, which does nothing for the React app on its separate host. Context for the next item.

---

## On localStorage — my answer is keep it

The objection reduces to "any XSS reads the token", so the only question is whether XSS is reachable. It isn't. No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` anywhere in `client/src/` or `server/src/`; four mainstream dependencies; React 19 escapes interpolated text. Alert `title`, `source` and the free-form `details` object are genuinely attacker-controlled (any API-key holder) and rendered in the incident UI — that's the path an attacker would aim at, and it renders as literal characters.

Moving to an `httpOnly` cookie would **introduce** a CSRF surface the header-based design doesn't have (`client.js:24`), needing `sameSite`, a CSRF token and `credentials: true` in CORS — real new code and new ways to get it wrong, against an attack with no current entry point.

Spend the effort on the CSP instead: one header, and it covers the actual future risk. **If you ever add a markdown or HTML renderer to the post-mortem view** — plausible, since `incidents.js:14` already accepts post-mortem bodies — revisit this with a sanitiser and treat it as blocking.

## Checked and clean

Your instincts were right on most of this: **bcrypt** cost 10 with per-password salt and a 72-char cap avoiding silent truncation; `passwordHash` protected twice over (`select: false` *and* the `toJSON` transform). **JWT expiry** always set and enforced. **Deleted users** — `auth.js:18` re-reads from the DB every request, so their tokens die immediately. **Roles come from the database**, not the token claim, so the `role` in the payload is decorative and a demotion takes effect next request. **No mass assignment** — `register` hardcodes `role: 'responder'` *and* Zod strips unknown keys *and* `validate` swaps in the parsed object; I tried to find a hole and there isn't one. **API keys**: `crypto.randomBytes(24)` = 192 bits, so unsalted SHA-256 is the correct choice — there's no dictionary to attack, and the timing question is moot because `apiKeyAuth.js:11` hashes the candidate and does an indexed equality lookup, with no byte-compare to observe. **Revoked keys are genuinely rejected** — I traced this one specifically, since `{revokedAt: null}` is the classic off-by-one: in MongoDB it matches null *or absent*, active keys have the field absent, revoked keys hold a Date, so both directions are correct. **Admin routes**: all eight routers checked, every mutating config route guarded, no route missing `auth`. **CORS/headers**: single named origin, no wildcard, no reflected origin, `credentials` correctly absent, 100kb body cap. **No NoSQL injection** — `validate` runs before every controller, so `{"email":{"$ne":null}}` is a 400 before any query is built.

**Overall:** the auth primitives are well built. Essentially all the exposure is finding 1 plus the open signup and missing login limit — and finding 1 is the one I'd act on today, before Phase 7. Tell me which you want fixed and I'll do them.

### Prompt

```text
Can you review the changes in the last few commits as if they were a pull request? Mainly the frontend (client/src) and the escalation fix in server/src/services/escalationService.js. Look for bugs, unclear code and anything that doesn't follow the conventions used in the rest of the codebase. Just list the findings; don't change anything yet.
```

<details><summary>Code0 actions (11 tool calls, results omitted)</summary>

- `mcp__git__git_log` 
- `mcp__git__git_status` 
- `Bash` `echo "=== commits touching escalationService ==="; git log --oneline -- server/src/services/escalationService.js; echo; echo "=== is my fix committed? ==="; git`
- `Bash` `echo "=== scope: cb676db..HEAD ==="; git diff --stat cb676db..HEAD; echo; echo "=== uncommitted ==="; git diff --stat`
- `mcp__code0-agent__spawn_agent` 
- `Bash` `git diff cb676db..HEAD -- server/src/services/escalationService.js`
- `Read` `client/src/api/hooks.js`
- `Bash` `cd client/src && echo "=== useRevokeApiKey call site ==="; grep -n -B3 -A6 "revoke\|Revoke" pages/Services.jsx | head -40; echo; echo "=== useOncall call site =`
- `Read` `client/src/pages/Postmortem.jsx`
- `Read` `client/src/App.jsx`
- `Read` `client/src/pages/AuthForm.jsx`

</details>

### Code0's reply

Scope is `cb676db..HEAD` — ~2,000 lines of new frontend across 20 files plus the escalation fix. Handing it to the PR Reviewer, then doing my own pass.Now my own pass. Starting with the escalation fix, since I wrote it and an independent check matters most there:My own pass is done. I'll hold the merged list until the PR Reviewer reports, but one finding is mine and worth stating now because it's a regression in the fix I wrote last turn:

**The `repeatCount` semantics I claimed to preserve aren't fully preserved.** With a policy whose steps all name the same person — say one step, `repeatCount: 3` — the old code would re-page that person at each repeat. My skip-forward loop now skips every one of those steps and returns `{ exhausted: true }` on the first deadline, so `nextEscalationAt` goes null and the repeats never happen. Alternating two-person policies are unaffected (I traced `[Alice, Bob]` with `repeatCount: 2` through all six steps). It's specifically the single-responder-with-repeats config that silently loses its repeats, and "page me, then page me twice more" is a plausible setup for a small team. That's a design question for you rather than something I'd fix unilaterally.

Two more from my pass, both the same shape — a route component reused across param changes because React sees the same element type at the same tree position:

- `client/src/pages/Postmortem.jsx:110` — `<Editor id={id} postmortem={data} />` seeds its form from `useState(() => ...)`, which only runs on mount. Navigating `/incidents/A/postmortem` → `/incidents/B/postmortem` reuses the instance, so A's typed text stays in the form while B's summary and timeline render around it, and saving writes A's text onto B. Needs URL editing or history to reach, but the consequence is data corruption. One-word fix: `key={id}`.
- `client/src/pages/AuthForm.jsx:26` — same mechanism, cosmetic: `formError` ("Email or password is incorrect") survives a `/login` ↔ `/register` switch.

I also chased two things that looked like bugs and aren't: `useRevokeApiKey` invalidates `['apiKeys', serviceId]` and the call site does pass `serviceId` (`Services.jsx:71`), and `useOncall` lacks the `enabled` guard that `useApiKeys` has but is only ever called with a real service id (`Dashboard.jsx:17`).

Waiting on the PR Reviewer for the rest of the frontend; I'll verify its findings and give you one merged list.

### Prompt

```text
Results from a helper: Review a pull request in the "quell" repo, checked out at /…
```

<details><summary>Code0 actions (7 tool calls, results omitted)</summary>

- `Bash` `cd "~/Library/Application Support/Code/User/globalStorage/frigga.code0/agent-sessions" && node -e " const fs=require('fs'); const lines=fs.rea`
- `Bash` `awk '/### 8\./,0' /tmp/pr.txt`
- `Bash` `cd client/src && echo "=== Incidents.jsx:75-95 ==="; sed -n '75,95p' pages/Incidents.jsx; echo; echo "=== Dashboard.jsx:16-32 ==="; sed -n '16,32p' pages/Dashbo`
- `Bash` `cd ~/Documents/frigga-cloud-project && git diff -- server/tests/integration/escalation.test.js server/tests/helpers/users.js`
- `Bash` `sed -n '18,30p' .github/workflows/ci.yml; echo "=== mms version ==="; node -e "console.log(require('./server/package.json').devDependencies)"; echo "=== actual `
- `Bash` `sed -n '105,118p' client/src/pages/AuthForm.jsx; echo "=== is AuthForm.jsx dirty? ==="; git status --porcelain client/src/pages/AuthForm.jsx || echo "clean"`
- `mcp__code0-agent__memory_append` 

</details>

### Code0's reply

Report cut at finding 8. Pulling the rest and verifying the main claims.Now verifying the claims I hadn't checked myself.**No code changed.** Merged list below: the PR Reviewer's findings plus mine, each verified against the code. I dropped nothing from its report, but I corrected one framing and resolved two of my own suspicions as false alarms. Its full report is beside this answer.

---

## Must fix before merge

**1. A failed background poll replaces the whole page with an error card** — `Incidents.jsx:81`, `IncidentDetail.jsx:56`, `Dashboard.jsx:39`

```jsx
{isLoading ? <Loading /> : error ? <ErrorState .../> : data.data.length === 0 ? ...
```

In TanStack Query v5 a query that already has data and then fails a refetch sets `error` **and keeps `data`**. These views poll every 10s (`hooks.js:6`), so one 500 or a brief blip throws away a good incident list and shows a full-page error, until the next poll restores it. On the detail page a responder mid-triage loses the incident they're reading. It's also why the stale-data dimming at `Incidents.jsx:89` never helps on the path that needs it most. *Fix:* `error && !data ? <ErrorState/> : ...`, surfacing refetch failure via the existing `isFetching` slot.

**2. A failed on-call lookup renders as "⚠ Nobody on call"** — `Dashboard.jsx:17,23`
`useOncall` destructures only `{ data, isLoading }`, so `data === undefined` after a failed request lands in the same branch as the server explicitly answering `{ user: null, source: 'none' }`. A dropped connection tells you, in amber, that a service has no on-call — the one claim on that dashboard that sends someone to fix a rota that isn't broken. *Fix:* give `error` its own arm.

**3. Post-mortem editor carries one incident's text onto another** — `Postmortem.jsx:110` *(mine)*
`Editor` seeds its form in `useState(() => ...)`, which runs only on mount. Both post-mortem URLs resolve to the same route element (`App.jsx:27`), so navigating A → B reuses the instance: A's typed text stays in the form while B's summary and timeline render around it, and saving writes A's text onto B. Needs URL editing or history to reach, but it's silent data corruption. *Fix:* `key={id}`.

## One decision, not a bug

**4. Single-responder policies now exhaust instead of repeating** — `escalationService.js:22-34`
The reviewer rated this a bug and so did I last turn. Both of us were working from the committed code — **your uncommitted `escalation.test.js` already pins it as intended** (`'is exhausted when every remaining step is the assignee'`, with an `onlyBob` / `repeatCount: 3` fixture). So this is your call, already made.

Worth restating the trade-off once, then I'll leave it: a one-step policy with `repeatCount: 3` and Bob assigned used to page Bob three more times; it now exhausts on the first tick and pages nobody again. Re-paging the same person is weaker than paging someone new, but much stronger than paging nobody, and `repeatCount` becomes a no-op for solo rotations. If you ever reverse it, keep the first skipped step as a fallback and return it instead of exhausting. Either way the decision belongs in a comment in the committed service, not only in the test.

## Smaller

**5.** `Services.jsx:17-20` — `await navigator.clipboard.writeText(apiKey)` has no `.catch`. It rejects on an insecure origin or denied permission; `setCopied(true)` never runs and the button silently stays "Copy". The modal says the key is shown **only once**, so a user who clicks Copy, sees nothing change, then clicks "I've saved it" has lost the key.

**6.** `AuthForm.jsx:26` *(mine)* — same component-reuse mechanism as #3, cosmetic: `formError` ("Email or password is incorrect") survives the `/login` ↔ `/register` switch via the link at `:105`.

**7.** `escalationService.js:9-10` — the JSDoc's `steps × (repeatCount + 1)` is now an upper bound on the counter, not the number of pages; the new test case jumps 0 → 2 and never pages step 1. The paragraph I added below explains skipping but leaves that sentence standing.

**8.** `escalationService.js:24-25` *(my comment, wrong)* — I wrote `String() not .equals(): assignee may be null`. That reason doesn't hold: line 26 already guards with `assignee &&`, and `ObjectId.prototype.equals(null)` returns false rather than throwing. Only the second clause (unit tests pass plain strings) is real.

**9.** `hooks.js:11` vs everything else *(mine)* — `useIncidents` returns the raw envelope while every other hook does `.then(r => r.data)`, hence `data.data.length` at the call site. It needs `meta` for pagination, but nothing says so. Also `clean` is used at line 11 and defined at line 103 — safe, since it's inside a deferred `queryFn`, but a reader has to prove that.

**10.** `workflow.mjs:25-31,237` — the listener pushes every status `>= 400`, and the script deliberately provokes three (401 wrong password, 400 short password, 401 revoked key), so PROBLEMS always prints expected noise under a message promising "no 5xx responses". It never touches `process.exitCode`, so a genuine page error exits 0.

**11.** No `ponytail:` markers in ~1,400 new client lines, where the server marks shortcuts in three places. Candidates: 10s polling (`hooks.js:6`), the 50-alert cap (`IncidentDetail.jsx:212`), the localStorage JWT.

**12.** `ci.yml:24` — the cache path `~/.cache/mongodb-binaries` probably doesn't match where mongodb-memory-server v12 downloads (`node_modules/.cache/mongodb-binaries`), making the cache a silent no-op. **I couldn't verify this** — neither directory exists on your machine. Setting `MONGOMS_DOWNLOAD_DIR` as a job env var makes the path correct either way, so it's safe regardless of who's right.

**13. Test gap:** `api/client.js` is the highest-value untested file — every request goes through it, it's pure logic, and it owns the only cross-module contract in the codebase (the `quell:unauthorized` event at `:44` that `AuthContext.jsx:29` listens for). If that handshake breaks, nothing fails anywhere and an expired session becomes an app that 401s on everything while still looking signed in.

## Verified correct

**The concurrency claim survives the fix** — `findOneAndUpdate` filters on the step it *read*, so a step jumping by more than 1 changes nothing; the exhausted path writes `null`, which BSON type bracketing keeps out of `{$lte: <Date>}`. Loop terminates and is bounds-safe. `String(user) === String(assignee)` is right because `populate('escalationPolicy')` doesn't populate step users, so both sides are ObjectIds. Query keys and invalidation are correct throughout (`incidentKeys` invalidates by the `['incidents']` prefix, matching every filter variant). Pagination disables correctly at both boundaries and never writes `page=0`. `Countdown` has no stale closure. `ProtectedRoute`, `ErrorBoundary`, and the vite/eslint configs are sound.

**Two of my own suspicions were wrong**, worth recording: `useRevokeApiKey` invalidates `['apiKeys', serviceId]` and the call site does pass `serviceId` (`Services.jsx:71`); `useOncall` lacks the `enabled` guard `useApiKeys` has but is only called with a real id (`Dashboard.jsx:17`).

**Also:** the demo credentials that used to ship in the login page are already gone in your working tree — just make sure that commit lands. Same for the `makeUser` counter fix in `tests/helpers/users.js`; that duplicate-email-on-fast-CI bug was real.

**Verdict:** merge after #1, #2 and #3. The frontend is in good shape — consistent style, real loading/empty/error states, sensible cache keys — and the escalation fix gets the hard part right. Say which you want and I'll apply them.

---

## Sub-agent: Security Reviewer

### Prompt

```text
Security review of the authentication and API-key code in "quell", an on-call/alerting app. Repo is checked out at ~/Documents/frigga-cloud-project. Read the real files on disk — do not guess. Report findings only; change nothing.

CONTEXT: The app ingests alerts from monitoring tools. Two classes of caller:
1. Humans who log in and get a JWT (Authorization: Bearer ...). JWT is stored in browser localStorage.
2. Machines that POST /api/alerts with an `x-api-key` header. Keys are per-Service, generated server-side, and only a SHA-256 hash of the key is stored (column `keyHash`, select: false). Keys can be revoked (`revokedAt`).
Roles: 'admin' and 'responder'. Some routes are admin-only.

FILES TO REVIEW (read every one):
- server/src/services/authService.js  (password hashing, token signing/verification)
- server/src/middlewares/auth.js  (JWT auth + role checks)
- server/src/middlewares/apiKeyAuth.js  (x-api-key verification)
- server/src/services/serviceService.js  (createApiKey, revokeApiKey, hashKey)
- server/src/middlewares/rateLimit.js
- server/src/app.js  (CORS, helmet/headers, body limits, error handling, logging)
- server/src/config/env.js  (secrets, defaults, validation)
- client/src/api/client.js
- client/src/context/AuthContext.jsx
Also read, for context: server/src/routes/*.js (to see which middleware guards which route, and which routes are admin-only), server/src/models/User.js, server/src/models/ApiKey.js, server/src/middlewares/error.js or equivalent, and server/src/validators/*.js.

SPECIFICALLY ASSESS, each with a verdict:
1. Password hashing — algorithm, cost factor, salting, whether the hash can leak via the API or logs.
2. JWT — signing algorithm (is `alg` pinned? any `none`/algorithm-confusion risk), secret strength and where it comes from, expiry (is there one?), whether expiry is enforced on verify, whether claims are validated, any way a deleted/disabled user's token keeps working, token revocation story.
3. API key generation — entropy source (crypto vs Math.random), length, format.
4. API key storage and comparison — unsalted SHA-256 of a high-entropy random key is defensible; say so if it is, but flag it if the key is low entropy or user-supplied. Check the comparison for timing-attack exposure and whether a DB lookup by hash makes that moot.
5. Revoked keys — trace the actual query in apiKeyAuth and confirm a revoked key (revokedAt set) is genuinely rejected. Check for an off-by-one/falsy bug (e.g. `revokedAt: null` vs `$exists`, or a filter that misses keys revoked but with a null-ish value).
6. Role checks on admin routes — is every admin-only route actually guarded? Look for a route that should be admin-only but isn't. Check the role comes from the DB, not from the token payload alone, and that a client cannot set its own role (e.g. mass-assignment on register/update).
7. Rate limiting — what is limited, keyed on what, in-memory or shared, bypassable? Is login brute-force limited, or only alert ingestion?
8. CORS and security headers — is helmet present, is CORS origin-restricted or wildcard, credentials handling.
9. Data leakage — passwordHash or keyHash in any response or log line, full API key logged anywhere, stack traces or internal error details returned to clients, verbose errors distinguishing "unknown email" from "wrong password".
10. localStorage for the JWT — give a real-world judgement for THIS app (internal on-call tool), not a generic "localStorage is bad". Say what the actual exploit path would be and whether anything in this codebase makes XSS plausible.

OUTPUT FORMAT: a list of findings, each with:
- Severity: Critical / High / Medium / Low / Informational
- Location: file:line
- What is wrong, concretely (quote the code)
- Exploit path: the actual steps an attacker takes, or "defence in depth / no direct exploit" if there isn't one
- Suggested fix: specific, minimal

Rank most severe first. Be strict about severity: do not inflate. If something is actually fine, say so explicitly in a short "checked and OK" list at the end — the user asked about specific areas and wants to know which are clean. Call out anything that looks like a deliberate, reasonable trade-off for an internal tool rather than a bug.

IMPORTANT: every finding must cite a real line you read. No speculative findings about code you did not open. If a file does not exist, say so.
```

<details><summary>Code0 actions (36 tool calls, results omitted)</summary>

- `Read` `server/src/services/authService.js`
- `Read` `server/src/middlewares/auth.js`
- `Read` `server/src/middlewares/apiKeyAuth.js`
- `Read` `server/src/config/env.js`
- `Read` `server/src/services/serviceService.js`
- `Read` `server/src/middlewares/rateLimit.js`
- `Read` `server/src/app.js`
- `Read` `server/src/models/User.js`
- `Read` `server/src/models/ApiKey.js`
- `Read` `server/src/middlewares/errorHandler.js`
- `mcp__fs__list_dir` `server/src/routes`
- `mcp__fs__list_dir` `server/src/validators`
- `Read` `client/src/api/client.js`
- `Read` `client/src/context/AuthContext.jsx`
- `Read` `server/src/routes/auth.js`
- `Read` `server/src/routes/apiKeys.js`
- `Read` `server/src/routes/services.js`
- `Read` `server/src/routes/alerts.js`
- `Read` `server/src/routes/incidents.js`
- `Read` `server/src/routes/policies.js`
- `Read` `server/src/routes/oncall.js`
- `Read` `server/src/routes/metrics.js`
- `Read` `server/src/validators/auth.js`
- `Read` `server/src/validators/service.js`
- `Read` `server/src/validators/alert.js`
- `Read` `server/src/validators/shared.js`
- `Read` `server/src/middlewares/validate.js`
- `Read` `server/src/controllers/authController.js`
- `Read` `server/src/controllers/serviceController.js`
- `Grep` `server`
- `Bash` `ls -la server/ 2>/dev/null; echo "---gitignore---"; cat .gitignore 2>/dev/null; cat server/.gitignore 2>/dev/null`
- `Read` `server/scripts/seed.js`
- `Bash` `echo "=== .env tracked ever? ===" && git log --all --oneline -- server/.env .env '*/.env' | head -20 && echo "(empty above = never committed)" && echo "=== .env`
- `Bash` `echo "=== register/signup mentions in docs+client ===" && grep -rn "register\|signup\|sign up" docs/ client/src/ README.md 2>/dev/null | grep -iv node_modules |`
- `Bash` `echo "=== revoked key tests ===" && grep -rn "revoke" server/tests/ | head -20 && echo && echo "=== express-rate-limit version ===" && grep -n '"express-rate-li`
- `Bash` `echo "=== dangerouslySetInnerHTML / innerHTML / eval in client ===" && grep -rn "dangerouslySetInnerHTML\|innerHTML\|eval(\|new Function" client/src/ server/src`

</details>

### Code0's reply

I'll read the files on disk. Starting with the core auth files.Read all nine primary files plus routes, models, validators, the error handler, seed script and package.json. `server/src/middlewares/error.js` does not exist — the equivalent is `server/src/middlewares/errorHandler.js`, which I reviewed.

---

# Findings

## 1. Open unauthenticated self-signup grants full read/write access to all incident data
**Severity: High** · **Confidence: certain**
**Location:** `server/src/routes/auth.js:7`, `server/src/services/authService.js:11-15`

```js
// routes/auth.js:7
router.post('/register', validate(schemas.register), ctrl.register);   // no auth, no invite, no domain check

// authService.js:11-15
async function register({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, passwordHash, role: 'responder' });
  return { token: signToken(user), user };      // token issued immediately
}
```

A `responder` is not a low-privilege role in this app. Cross-referencing the routers, a responder can reach: `GET /api/services` and `/api/services/:id` (`routes/services.js:11,13`), `GET /api/services/:id/shifts` (`:20`), every incident route including `acknowledge`, `resolve`, `notes` and `PUT /postmortem` (`routes/incidents.js:7-14` — `router.use(auth)` only), `GET /api/oncall/current` (`routes/oncall.js:7`) and `GET /api/metrics/summary` (`routes/metrics.js:7`).

**Exploit path:** attacker finds the deployed API, `POST /api/auth/register` with any name/email/8-char password, receives a JWT, then reads the full service inventory, on-call rota (who is awake and when), every incident title and timeline, and can acknowledge or resolve live incidents — silencing a real page. No admin action, no email verification, no approval.

The comment at `authService.js:10` ("Admins are created by the seed script, never by self-signup") shows the *role* boundary was thought about deliberately; the *registration* boundary appears not to have been. This is the single highest-impact item.

**Suggested fix (minimal):** gate registration. Either restrict it to an allowed email domain in `validators/auth.js:5` (`z.email().refine(e => e.endsWith('@yourcompany.com'))`), or drop the route entirely and create users via `scripts/seed.js` / an admin-only `POST /api/users`.

---

## 2. No rate limiting or lockout on login — unrestricted password brute force
**Severity: High** · **Confidence: certain**
**Location:** `server/src/routes/auth.js:8`, `server/src/middlewares/rateLimit.js:5-11`

`rateLimit.js` defines exactly one limiter, and it is applied to exactly one route:

```js
// routes/alerts.js:8  — the ONLY use of alertRateLimit in the codebase
router.post('/', alertRateLimit, apiKeyAuth, validate(alert), ctrl.ingest);

// routes/auth.js:8  — no limiter
router.post('/login', validate(schemas.login), ctrl.login);
```

There is no failed-attempt counter on `User` (`models/User.js:5-23` has `name`, `email`, `passwordHash`, `role` only) and no lockout in `authService.login`. Combined with a password policy of 8 characters with no complexity or breach-list requirement (`validators/auth.js:6`), and a known set of seeded emails following the `first@quell.dev` pattern (`scripts/seed.js:28-31`).

**Exploit path:** attacker enumerates a valid email (trivially, via finding #5), then sends `POST /api/auth/login` in parallel against a common-password list. `bcrypt` cost 10 is the only brake — roughly 60-100 ms per attempt single-threaded, but the server will happily process many concurrently, and the attacker can also run the list across many accounts at once. Nothing logs, alerts or blocks. A successful hit on `admin@quell.dev` yields full admin.

**Suggested fix:** add a second limiter in `middlewares/rateLimit.js` keyed on `ipKeyGenerator(req)` + `req.body.email`, ~10 attempts per 15 minutes, and apply it to `/login` and `/register` in `routes/auth.js`.

---

## 3. Alert rate limiter is keyed on an attacker-chosen header, so it limits nothing against a deliberate sender
**Severity: Medium** · **Confidence: certain**
**Location:** `server/src/middlewares/rateLimit.js:8`

```js
keyGenerator: (req) => req.get('x-api-key') || 'anonymous',
```

The bucket is chosen by the client. Note also the middleware order at `routes/alerts.js:8` — `alertRateLimit` runs *before* `apiKeyAuth`, so the header has not been validated when it is used as the bucket key.

**Exploit path:** an unauthenticated attacker sends `POST /api/alerts` with a fresh random `x-api-key` value on every request. Each request lands in its own empty 600/minute bucket, so the limiter never fires. Every request still reaches `apiKeyAuth`, which performs an indexed `findOneAndUpdate` on `ApiKey` (`apiKeyAuth.js:10-13`) before returning 401 — so the attacker converts unlimited HTTP requests into unlimited database round-trips. This is a resource-exhaustion issue only; it does not get them past authentication, and an *honest* noisy sender (which is what the comment at `rateLimit.js:4` targets) is still correctly limited.

Secondary, same file: the limiter uses express-rate-limit's default in-memory store. With `RUN_WORKER=true` or more than one instance, each process keeps its own counters and the effective limit multiplies.

**Suggested fix:** fall back to IP rather than a shared literal — `keyGenerator: (req) => req.get('x-api-key') || ipKeyGenerator(req)` — and add a separate, tighter IP-keyed limiter in front of it so unauthenticated floods are capped regardless of header.

---

## 4. `POST /api/auth/register` leaks which emails are registered
**Severity: Low** · **Confidence: certain**
**Location:** `server/src/middlewares/errorHandler.js:16-21`, with `server/src/models/User.js:8`

`login` is carefully written to avoid this (`authService.js:17-22` — one message for both unknown email and wrong password, and the comment says so explicitly). But `email` is `unique: true` (`User.js:8`), and the generic error handler turns the resulting Mongo duplicate-key error into a specific message:

```js
} else if (err.code === 11000) {
  e = new AppError(409, 'DUPLICATE',
    `Duplicate value for ${Object.keys(err.keyValue || {}).join(', ')}`);
}
```

**Exploit path:** attacker POSTs `/api/auth/register` with a candidate email. `409 DUPLICATE / "Duplicate value for email"` means the account exists; `201` means it did not (and the attacker now owns a responder account, per finding #1). This hands them the valid-account list needed for finding #2. Minor on its own — email addresses at a company are guessable anyway — but it directly undermines the deliberate care taken in `login`.

**Suggested fix:** in `authService.register`, catch `err.code === 11000` and throw the same generic `AppError` used for a successful-looking registration, or pre-check with `User.exists` and return an identical response either way.

---

## 5. JWT verification does not pin the algorithm
**Severity: Low** (defence in depth — no direct exploit) · **Confidence: certain**
**Location:** `server/src/middlewares/auth.js:13`

```js
payload = jwt.verify(token, env.JWT_SECRET);     // no { algorithms: ['HS256'] }
```

**Exploit path:** none today, and I want to be explicit about why rather than inflate this. `jsonwebtoken` v9 (`package.json:28`) refuses `alg: none` whenever a secret is supplied, so the classic `none` attack fails. The RS256→HS256 confusion attack requires the server to verify with a public key; here the verification material is a symmetric secret that is never published, so there is nothing for an attacker to re-sign with. The risk is purely future-facing: if anyone later moves this app to asymmetric keys, the missing `algorithms` option becomes a full authentication bypass, and the change would look harmless in review.

**Suggested fix:** `jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] })`. One argument.

---

## 6. No server-side token revocation; logout is client-side only
**Severity: Low** — and arguably a reasonable trade-off · **Confidence: certain**
**Location:** `server/src/services/authService.js:8`, `client/src/context/AuthContext.jsx:12-16`

```js
// authService.js:8 — 1 day by default (env.js:9)
jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });

// AuthContext.jsx:12-16 — logout just forgets the token
const logout = useCallback(() => { tokenStore.clear(); setUser(null); queryClient.clear(); }, [queryClient]);
```

Two of the three things usually wrong here are already handled, and handled well — see the "checked and OK" list. What remains: a token captured from a browser stays valid until `exp`, and nothing (logout, password change, incident response) can kill it early. The only lever is rotating `JWT_SECRET`, which logs out everyone.

**Exploit path:** attacker obtains a token (shared machine, browser extension, copied from devtools), and retains responder or admin access for up to 24 hours after the user logs out or changes their password. No way for an admin to cut it off.

**Suggested fix:** if you want a cheap kill switch, add a `tokensValidFrom` date to `User` and compare it to `payload.iat` in `auth.js` after the existing `findById`; set it on logout and password change. For an internal tool with a 1-day expiry, deferring this is a defensible call — just make it a conscious one.

---

## 7. `JWT_SECRET` minimum length of 16 characters permits a brute-forceable secret
**Severity: Low** · **Confidence: certain**
**Location:** `server/src/config/env.js:8`

```js
JWT_SECRET: z.string().min(16),
```

16 characters passes validation, and `.env.example:5` suggests `change-me-to-a-long-random-string` — a 33-character but entirely guessable string that *would* pass. The actual configured secret in the local `server/.env` is 64 hex characters (I checked its length and first four characters only; it is not committed — `git log --all -- server/.env` is empty, and `.gitignore:2` lists `.env`), so this deployment is fine. The validator is what permits a bad one on the next deploy.

**Exploit path:** operator deploys with a short or placeholder secret. Attacker registers (finding #1), takes their own valid JWT, cracks the HMAC offline with hashcat mode 16500, then forges `{ sub: <any user id>, role: 'admin' }` — total compromise. The DB lookup in `auth.js:18` does not help: a forged token for a real admin's `sub` resolves to a real admin user.

**Suggested fix:** `z.string().min(32)` and change `.env.example` to show `openssl rand -hex 32` instead of a placeholder phrase.

---

## 8. Client ships with no Content-Security-Policy
**Severity: Informational** · **Confidence: certain**
**Location:** `client/index.html` (no `Content-Security-Policy` meta tag present), `server/src/app.js:10`

`helmet()` at `app.js:10` sets a CSP on *API* responses, which are JSON — it does nothing for the React app, which is served from a separate static host. This is context for item 10 below rather than a defect in itself.

**Suggested fix:** add a `Content-Security-Policy` meta tag or host header for the client with `default-src 'self'` and `connect-src 'self' <api origin>`.

---

# Checked and OK

**1. Password hashing — OK.** `bcrypt.hash(password, 10)` (`authService.js:12`) — bcryptjs v3, per-password salt generated and embedded automatically, cost 10 (~60-100 ms). Cost 12 would be better but 10 is within current defensible range, and `validators/auth.js:6` caps input at 72 chars, correctly avoiding bcrypt's silent truncation. The hash cannot leak: `passwordHash` is `select: false` (`User.js:10`) *and* deleted in the `toJSON` transform (`User.js:16-20`) — belt and braces. `login` is the only query that opts in with `.select('+passwordHash')` (`authService.js:19`), and the user it returns still passes through `toJSON`. No log line prints a user object.

**2a. JWT expiry — OK.** `expiresIn: env.JWT_EXPIRES_IN`, defaulting to `'1d'` (`env.js:9`), is always set at `authService.js:8`. `jwt.verify` enforces `exp` by default, and the failure is caught at `auth.js:14-16` and returned as 401.

**2b. Deleted or disabled user — OK, and done properly.** `auth.js:18-19` re-reads the user from the database on every request and 401s if absent. A deleted user's token stops working immediately. Many codebases trust `payload` here; this one does not.

**2c. Role source — OK, and done properly.** `requireRole` reads `req.user.role` (`auth.js:28`), and `req.user` is the Mongo document from `auth.js:18` — not the `role` claim in the token. A role *downgrade* in the database takes effect on the next request, which is the behaviour you want. The `role` claim in the payload (`authService.js:8`) is decorative and never trusted.

**2d. Mass assignment of `role` — OK.** `authService.register` hardcodes `role: 'responder'` (`authService.js:13`), so `role` in the body is ignored regardless. Independently, the Zod schema at `validators/auth.js:3-7` strips unknown keys by default, and `validate` replaces `req.body` with the *parsed* object (`validate.js:18`) rather than the raw one — so `{"role":"admin"}` never reaches the service layer. There is no user-update route at all. Two independent defences; I tried to find a hole here and there isn't one.

**3. API key generation — OK.** `crypto.randomBytes(24).toString('base64url')` (`serviceService.js:54`) — CSPRNG, 192 bits of entropy, prefixed `qk_` for recognisability. Not `Math.random`. More than sufficient.

**4. API key storage and comparison — OK, as you suspected.** Unsalted SHA-256 (`serviceService.js:8`) is the right choice here precisely because the key is 192-bit CSPRNG output and server-generated, never user-supplied — there is no dictionary to attack, so a salt and a slow KDF would buy nothing and cost a lookup. `keyHash` is `select: false` and stripped in `toJSON` (`ApiKey.js:9,18-21`), and `createApiKey` returns the plaintext key exactly once (`serviceService.js:61`), stored only to the git-ignored `scripts/.demo-keys.json` by the seed script (`seed.js:78`, `.gitignore:7`). **Timing:** no app-level comparison exists to attack — `apiKeyAuth.js:11` hashes the candidate and looks it up by indexed equality on a unique index, so the DB B-tree does the matching and no byte-by-byte early-exit is observable. The `crypto.timingSafeEqual` question is moot by construction. Storing only the `prefix` (first 8 chars = `qk_` plus 5) for display is also a nice touch.

**5. Revoked keys — OK, genuinely rejected. I traced this specifically.**
```js
// apiKeyAuth.js:11
{ keyHash: hashKey(key), revokedAt: null },
```
This is the pattern that usually *is* an off-by-one, so: in MongoDB, `{field: null}` matches documents where the field is null **or absent**. `ApiKey.revokedAt` has no default (`ApiKey.js:13`), so active keys have the field absent and *do* match; revoked keys hold a `Date` and do *not*. The semantics are correct in both directions. Confirmed by the existing tests rather than by reasoning alone — `server/tests/integration/models.test.js:42` asserts the absent-field case matches, and `server/tests/integration/alerts.test.js:170-173` sets `revokedAt` on every key and asserts 401. `revokeApiKey` uses the same filter (`serviceService.js:67-68`), making revocation correctly idempotent (second call 404s). No bug here.

**6. Admin route coverage — OK; I checked every router.** All eight routers reviewed. Every mutating config route is `requireRole('admin')`: service create/update/delete (`services.js:12,14,15`), API key list/create (`services.js:17,18`), shift create/delete (`services.js:21,22`), key revoke (`apiKeys.js:5`), and the entire policy router via `router.use(auth, requireRole('admin'))` (`policies.js:7`). No unguarded route and no route missing `auth` — I specifically looked for the one you expected to find and it isn't there. The reads deliberately open to responders (`services.js:11,13,20`, all of `incidents.js`, `oncall.js:7`, `metrics.js:7`) are correct for an on-call tool: responders need the service list, rota and incidents to do the job. Note this is also why finding #1 matters — the role model is sound, the gate in front of it is not.

**7. Partial — see findings #2 and #3.** What *is* limited: alert ingestion only. What is not: login, registration, and every authenticated route.

**8. CORS and headers — OK.** `helmet()` with defaults (`app.js:10`) and `cors({ origin: env.CLIENT_URL })` (`app.js:11`) — a single named origin, not `*`, not a reflected `req.headers.origin`. `credentials: true` is correctly *absent*, since the token travels in an `Authorization` header (`client.js:24`) rather than a cookie, so there is no CSRF surface to protect and no need to permit credentialed cross-origin requests. `express.json({ limit: '100kb' })` (`app.js:12`) bounds the body, and the 413 is handled cleanly (`errorHandler.js:24-25`). `CLIENT_URL` defaulting to `http://localhost:5173` (`env.js:10`) fails closed — forgetting it in production breaks the client rather than opening the API.

**9. Data leakage — OK.** No response or log line exposes `passwordHash`, `keyHash` or a full API key. Stack traces are returned only under `NODE_ENV === 'development'` (`errorHandler.js:31`) and `NODE_ENV` is a validated enum (`env.js:5`); production gets a flat `"Something went wrong"`. `console.error(err)` at `errorHandler.js:29` goes to server logs only. `login` does not distinguish unknown email from wrong password (`authService.js:20-21`). Mongoose `CastError` is mapped to a 400 that names only the field (`errorHandler.js:14-15`), not the internal error. The one exception is register's duplicate-key message — finding #4.

**Bonus, since it is adjacent: NoSQL injection — OK.** `validate` runs before every controller and replaces the body with the Zod-parsed value (`validate.js:18`), so `email` reaching `User.findOne({ email })` (`authService.js:19`) is guaranteed to be a string — `{"email": {"$ne": null}}` is rejected with a 400 by `validators/auth.js:10` before the query is built. Same for `dedupKey` (`validators/alert.js:8`) and all `objectId` params (`validators/shared.js:3`). The ordering of `validate` before the controller on every route is what makes this hold.

---

## 10. localStorage for the JWT — real-world judgement for this app

**Verdict: acceptable, and not worth changing here.** Not the generic answer, so here is the reasoning specific to this codebase.

The localStorage objection reduces entirely to "any XSS reads the token". So the question is whether XSS is reachable here. The untrusted input is real and significant: alert `title`, `source`, `dedupKey` and an arbitrary `details` object (`validators/alert.js:4-10` — `z.record(z.string(), z.unknown())` accepts any shape) come from machine senders holding an API key, and all of it is rendered in the incident UI. That is exactly the path an attacker would aim for.

It does not land. `grep` for `dangerouslySetInnerHTML`, `innerHTML`, `eval(` and `new Function` across `client/src/` and `server/src/` returns nothing. React escapes interpolated text by default, so an alert titled `<img src=x onerror=...>` renders as literal characters. With no HTML sink anywhere in the client, there is no first-party XSS vector to chain from — and without XSS, localStorage and an `httpOnly` cookie are equivalent in practice.

Two caveats worth stating plainly. First, the absence of a CSP (finding #8) means that if an HTML sink is ever introduced — a markdown renderer for post-mortems is the obvious candidate, given `incidents.js:14` already accepts post-mortem bodies — there is no second line of defence, and the token is one `localStorage.getItem('quell.token')` away. Second, moving to an `httpOnly` cookie would *introduce* a CSRF surface that the current header-based design (`client.js:24`) does not have, requiring `sameSite`, a CSRF token and `credentials: true` in CORS. That is a meaningful amount of new code and new ways to get it wrong, traded against an attack that currently has no entry point.

**Recommendation:** keep localStorage. Spend the effort on the CSP instead — it is one header, it covers the actual future risk, and it costs nothing. If a markdown or HTML renderer is ever added to the post-mortem view, revisit this with a sanitiser and treat it as a blocking review item.

---

## Overall risk

**Medium-High for an internet-reachable deployment, Low once registration is closed** — the authentication primitives (hashing, key generation and storage, revocation checks, DB-sourced roles, admin route coverage, injection defence) are genuinely well built, and the exposure comes almost entirely from the open signup endpoint plus the absent login rate limit, which are two small, independent fixes.

Nothing I changed; report only. Findings #1, #2, #3, #7 are the ones I'd fix before this is reachable from the internet; #4, #5, #6, #8 are cheap hardening.

---

## Sub-agent: PR Reviewer

### Prompt

```text
Review a pull request in the "quell" repo, checked out at ~/Documents/frigga-cloud-project. Read the real files on disk and use git. Report findings only — change nothing.

SCOPE: the diff `cb676db..HEAD` (two commits: f739865 "feat(client): React frontend with e2e workflow test" and d64d293 "test: React component tests, CI workflow, reproduction test for escalation bug #9").

Review these, and ONLY these:
- Everything under `client/src/` (App.jsx, main.jsx, api/client.js, api/hooks.js, components/*.jsx, context/*.jsx, pages/*.jsx, utils/format.js, tests/*.test.jsx)
- `server/src/services/escalationService.js` (the bug #9 fix)
- `client/vite.config.js`, `client/eslint.config.js`, `.github/workflows/ci.yml` — lightly, for config mistakes only

IGNORE entirely: `client/package-lock.json`, all `.png` files, `docs/*.md`, `client/e2e/shots/`.
`client/e2e/workflow.mjs` — skim only; flag real bugs, not style.

WHAT TO LOOK FOR, in priority order:
1. **Bugs.** Real defects: wrong logic, unhandled null/undefined, race conditions, stale closures, missing dependency arrays or wrong deps in useEffect/useCallback/useMemo, incorrect react-query cache keys or missing invalidation after a mutation, error states that render nothing or crash, off-by-one in pagination, incorrect date/time handling, anything that breaks on an empty list or a failed request.
2. **The escalation fix specifically.** `nextEscalation(policy, step, now, assignee)` now loops forward skipping steps whose user matches the current assignee, and `escalateOne` passes `incident.assignee`. Check hard for: does it preserve repeatCount semantics? Can it loop forever or skip too far? Does it still terminate (exhaustion)? Does the claim in `escalateOne`'s `findOneAndUpdate` (matching on `escalationStep`) still prevent two workers escalating twice, given the step can now jump by more than 1? Is the `String(user) === String(assignee)` comparison correct for ObjectIds and for a null/undefined assignee? Any case where it now escalates to nobody when it previously would have paged someone?
3. **Unclear code.** Anything a reviewer would have to read twice: misleading names, a comment that contradicts the code, dead code, a clever one-liner that should be three lines, duplicated logic that already exists elsewhere in the repo.
4. **Convention mismatches with the rest of the codebase.** Read the pre-existing server code (`server/src/services/*.js`, `server/src/middlewares/*.js`) to learn the house style: concise JSDoc on exported functions, comments that explain *why* not *what*, `ponytail:` comments marking deliberate shortcuts with their ceiling, early returns, no speculative abstraction. Then check whether the new client code follows a consistent internal style and flag where it diverges from itself or from the server's conventions. Also check the client tests against the server tests' style (`server/tests/integration/*.test.js` use node:test + assert/strict, dense, with assertion messages).
5. **Missing tests.** Only two client test files exist (AuthForm.test.jsx, IncidentDetail.test.jsx) for ~20 source files. Say which untested area carries the most risk — don't just list everything untested.

OUTPUT FORMAT: findings ranked most important first, each with:
- Severity: Bug / Correctness risk / Unclear / Convention / Test gap
- Location: file:line
- What is wrong (quote the code)
- Why it matters — the concrete scenario where it goes wrong, or "cosmetic" if it doesn't
- Suggested fix, specific and minimal

Be strict about what counts as a finding. Do NOT pad the list with nitpicks, preferences, or "consider extracting this". If the code is fine, say so. Every finding must cite a line you actually read. End with a one-paragraph verdict: is this ready to merge, and what (if anything) must be fixed first.
```

<details><summary>Code0 actions (49 tool calls, results omitted)</summary>

- `mcp__git__git_diff` 
- `mcp__git__git_log` 
- `Read` `server/src/services/escalationService.js`
- `mcp__git__git_diff` `server/src/services/escalationService.js`
- `Read` `client/src/api/hooks.js`
- `Read` `client/src/api/client.js`
- `Read` `client/src/App.jsx`
- `Read` `client/src/main.jsx`
- `Read` `client/src/pages/Incidents.jsx`
- `Read` `client/src/pages/IncidentDetail.jsx`
- `Read` `client/src/context/AuthContext.jsx`
- `Read` `client/src/context/ToastContext.jsx`
- `Read` `client/src/utils/format.js`
- `Read` `client/src/components/ProtectedRoute.jsx`
- `Read` `client/src/pages/Dashboard.jsx`
- `Read` `client/src/pages/Postmortem.jsx`
- `Read` `client/src/pages/Services.jsx`
- `Read` `client/src/components/States.jsx`
- `Read` `client/src/components/ui.jsx`
- `Read` `client/src/components/ErrorBoundary.jsx`
- `Read` `client/src/components/Badges.jsx`
- `Read` `client/src/components/Layout.jsx`
- `Read` `client/src/tests/IncidentDetail.test.jsx`
- `Read` `client/src/tests/AuthForm.test.jsx`
- `Read` `client/vite.config.js`
- `Read` `client/eslint.config.js`
- `Read` `.github/workflows/ci.yml`
- `Read` `client/package.json`
- `Read` `client/src/pages/AuthForm.jsx`
- `mcp__git__git_diff` `server/tests/integration/escalation.test.js`
- `mcp__fs__list_dir` `server/src/models`
- `Read` `server/src/models/EscalationPolicy.js`
- `Read` `server/src/models/Incident.js`
- `Read` `server/src/models/IncidentEvent.js`
- `mcp__code0-ide__search_code` 
- `Grep` `server/src`
- `Read` `server/src/services/incidentService.js`
- `Read` `server/src/services/postmortemService.js`
- `Grep` `server/src`
- `Grep` `server`
- `mcp__git__git_diff` `server/tests/integration/escalation.test.js`
- `mcp__git__git_status` 
- `mcp__git__git_diff` `client/src`
- `mcp__git__git_diff` `client/e2e/workflow.mjs`
- `Read` `client/e2e/workflow.mjs`
- `Grep` `~/Documents/frigga-cloud-project`
- `Read` `server/src/services/oncallService.js`
- `Grep` `server/src/models/User.js`
- `Grep` `server`

</details>

### Code0's reply

I'll start by getting the diff and orienting myself.Let me read the escalation fix and the client source in parallel.Reviewed the full diff against HEAD (note: the working tree has uncommitted changes to several in-scope files — `AuthForm.jsx`, `AuthForm.test.jsx`, `escalation.test.js` — so I reviewed the **committed** versions and flag the difference where it matters).

---

## Findings

### 1. Bug — escalation gives up immediately on single-user policies, losing every repeat page
**`server/src/services/escalationService.js:22-34`**

```js
for (let next = step + 1; next < total; next++) {
  const { user, waitMinutes } = steps[next % steps.length];
  if (assignee && String(user) === String(assignee)) continue;
  return { exhausted: false, step: next, ... };
}
return { exhausted: true };
```

Because the loop wraps modulo `steps.length`, a policy whose steps all name one person can never produce a non-matching step. Policy `[{user: bob, waitMinutes: 5}]` with `repeatCount: 3` (legal — `steps` only requires `.min(1)`, `repeatCount` accepts 0–5) and Bob assigned: `next` runs 1, 2, 3, every one resolves to Bob, all skipped → `{ exhausted: true }` on the **first** tick. `escalateOne` then writes `nextEscalationAt: null` and an `escalation_exhausted` event, and that incident is never paged again.

Before this change the same incident got three more pages to Bob. A solo on-call with "repeat 3× if nobody answers" is the most common small-team configuration, and it is exactly the case that now degrades from four pages to one. The seed (`server/scripts/seed.js:45-49`, three distinct users, `repeatCount: 1`) doesn't hit it, so nothing in the test suite at HEAD catches it.

Note the uncommitted `escalation.test.js` asserts this as intended (`'is exhausted when every remaining step is the assignee'`), so it may be a conscious call — but that test isn't in this PR and nothing in the committed code says so. Re-paging the same person is weaker than paging someone new; it is much stronger than paging nobody.

**Fix** — keep a skipped step as a fallback instead of discarding it:
```js
let fallback = null;
for (let next = step + 1; next < total; next++) {
  const { user, waitMinutes } = steps[next % steps.length];
  const hit = { exhausted: false, step: next, user,
    nextEscalationAt: new Date(now.getTime() + waitMinutes * 60_000) };
  if (assignee && String(user) === String(assignee)) { fallback ??= hit; continue; }
  return hit;
}
return fallback ?? { exhausted: true };
```

---

### 2. Bug — one failed background poll replaces the whole page with an error card
**`client/src/pages/Incidents.jsx:79-83`**, same shape at **`IncidentDetail.jsx:56-57`** and **`Dashboard.jsx:39-40`**

```js
{isLoading ? <Loading /> : error ? <ErrorState error={error} onRetry={refetch} /> : data.data.length === 0 ? ...
```

In TanStack Query v5 a query that already has data and then fails on refetch sets `error` **while keeping `data`**. These views poll every 10 s (`hooks.js:6,12,20`), so a single 500 or a two-second network blip discards a perfectly good incident list and shows a full-page error box; the next successful poll puts it back. On the detail page a responder mid-triage loses the incident they are reading.

This is also why the `isPlaceholderData` dimming at `Incidents.jsx:89` — the nice touch of keeping stale rows visible — never helps on the path that most needs it.

**Fix** — prefer stale data over an error when both exist: `error && !data ? <ErrorState/> : ...`, and surface the refetch failure the way a stale load already is (the existing `isFetching` indicator at `Incidents.jsx:47` is the natural slot).

---

### 3. Bug — a failed on-call lookup renders as "Nobody on call"
**`client/src/pages/Dashboard.jsx:21-29`**

```js
{isLoading ? <span>…</span> : data?.user ? (...) : <span className="...text-amber-600">⚠ Nobody on call</span>}
```

`useOncall` has no error branch, so `data` being `undefined` after a failed request falls into the same arm as the server explicitly answering `{ user: null, source: 'none' }` (`oncallService.js:59`). A 500 or a dropped connection tells the user, in amber, that a service has nobody on call — the one claim on this dashboard that would make someone go fix a rota that isn't broken.

**Fix** — destructure `error` from `useOncall` and give it its own arm (`⚠ Could not load` or similar) before the `data?.user` check.

---

### 4. Unclear — the JSDoc's arithmetic no longer holds
**`server/src/services/escalationService.js:9-10`**

```
 * escalationStep counts across repeats, so with 3 steps and repeatCount 1 the steps run
 * 0,1,2,3,4,5 and the user for step n is steps[n % 3]. Total runs = steps × (repeatCount + 1).
```

With skipping, `steps × (repeatCount + 1)` is now an upper bound on the step counter, not the number of pages — the reproduction case in the new test jumps 0 → 2 and never pages step 1 at all. The paragraph added below it (lines 12-16) explains the skip well, but leaves the earlier sentence standing as if nothing changed; a reader doing escalation-budget arithmetic from line 10 gets the wrong answer.

**Fix** — one clause: "`steps × (repeatCount + 1)` bounds the counter; skipped steps mean fewer actual pages."

---

### 5. Bug (minor) — unhandled clipboard rejection on the once-only API key
**`client/src/pages/Services.jsx:17-20`**

```js
const copy = async () => {
  await navigator.clipboard.writeText(apiKey);
  setCopied(true);
};
```

`writeText` rejects on an insecure origin or a denied permission. Nothing catches it: the promise rejects unhandled, `setCopied(true)` never runs, and the button silently stays "Copy". Given the modal's own copy — "It is shown **only once**" (line 30) — a user who clicks Copy, sees no change, and clicks "I've saved it" loses the key.

**Fix** — `.catch(() => toast('Copy failed — select the key and copy it manually', 'error'))`; `toast` is already imported in the parent, so pass it in or move `copy` up.

---

### 6. Unclear — the comment's stated reason for `String()` is wrong
**`server/src/services/escalationService.js:24-25`**

```js
// String() not .equals(): assignee may be null, and `user` is an ObjectId here but a plain
// value when nextEscalation is called directly.
```

The first reason doesn't hold twice over: line 26 already guards with `assignee &&`, and `ObjectId.prototype.equals(null)` returns `false` rather than throwing. Only the second reason (tests pass plain strings) is real. A reader trying to understand the null guard will look for a problem that isn't there.

**Fix** — drop the first clause: `// String(), not .equals(): the unit tests pass plain strings for `user`.`

---

### 7. Convention — no `ponytail:` markers anywhere in ~1,400 new client lines
The server marks deliberate shortcuts with their ceiling in three places (`oncallService.js:18`, `serviceService.js:41`, `escalationService.js:90`). The client has several of exactly that kind and none are marked: 10 s polling instead of a live feed (`hooks.js:6`), the 50-alert display cap surfaced as "Showing the latest 50" (`IncidentDetail.jsx:212`), a JWT in `localStorage` with no refresh (`client.js:4-10`). The client code is internally consistent otherwise and reads like the server's — early returns, comments that explain why (`client.js:43`, `Incidents.jsx:11`, `AuthContext.jsx:23-24` are all good examples of the house style) — this is the one convention it drops.

**Fix** — one `ponytail:` line each on `POLL_MS` and the alert cap.

---

### 8. Bug (minor, e2e) — the PROBLEMS report is never empty and never fails the run
**`client/e2e/workflow.mjs:25-31` and `237-241`**

The response listener pushes **every** status `>= 400`, but the script deliberately provokes at least three: the wrong-password 401 (step 1b), the short-password 400 (8a), and the revoked-key 401 it asserts on (7c). The closing message then reads `'No console errors, page errors or 5xx responses.'` — a 5xx claim from a `>= 400` filter — so the PROBLEMS block always prints expected noise, and a reader learns to skip it. `problems` also never touches `process.exitCode` (line 236), so a genuine page error exits 0.

**Fix** — filter to `>= 500` to match what the message promises, and let `problems.length` contribute to the exit code.

---

### 9. Test gap — `api/client.js` is the highest-risk untested file
Of the ~20 untested source files the one that matters is `client/src/api/client.js`. Every request in the app goes through it; it is pure logic with no DOM, so it is the cheapest thing in the client to test; and it owns the only cross-module contract in the codebase — the `quell:unauthorized` event at line 44 that `AuthContext.jsx:29-32` listens for to log the user out. If that handshake breaks (renamed event, the `&& token` guard, the 204 early return at line 40 bypassing it) nothing anywhere fails, and an expired session silently becomes an app that 401s on every call while still looking signed in. Four `vi.stubGlobal('fetch', ...)` cases cover it: the `{data}` unwrap, a `{error:{...}}` body becoming an `ApiError` with `details` intact (which `AuthForm.jsx:46-47` depends on), the 401 event firing, and `fetch` rejecting → `ApiError(0, NETWORK)`.

Second, smaller: `utils/format.js` has four untested branches in `timeAgo` and an inconsistency worth pinning down — `formatMinutes` guards `null` (line 16) while `formatDateTime` and `timeAgo` render `"Invalid Date"` for the same input.

The two existing test files are good: `IncidentDetail.test.jsx` covers the whole `canAck` permission matrix including the pending and post-ack states, and the `vi.hoisted` comment at line 8 earns its place. Neither exercises an error state, which is finding #2's blind spot.

---

## Checked and found correct

- **The concurrency claim still holds.** `findOneAndUpdate` filters on `escalationStep: incident.escalationStep` — the value *read*, not the new one — so a step jumping by more than 1 makes no difference: two workers reading the same document both match on the old step, the first wins, the second no-ops. The exhausted path is covered too: it writes `nextEscalationAt: null`, and BSON type bracketing means `null` doesn't match `{$lte: <Date>}`, which the existing test at `escalation.test.js:206` already asserts.
- **Termination and bounds.** The loop is bounded by `total` and strictly increments; empty/missing policy gives `total = 0` and exhausts without indexing.
- **`String(user) === String(assignee)`** is correct here: `populate('escalationPolicy')` populates the policy, not its step users, so both sides are `ObjectId`s and stringify to the same 24-hex.
- **Escalation timing doesn't regress** — skipping to a later step pages the next person *earlier* than before, using the landing step's own `waitMinutes`, consistent with the pre-existing semantics.
- **react-query keys and invalidation** are right throughout: `incidentKeys` (`hooks.js:64`) invalidates by the `['incidents']` prefix, which correctly matches every `['incidents', filters]` variant; every mutation invalidates what it changes.
- **Pagination edges** (`Incidents.jsx:135-143`): both buttons disable correctly at the single-page boundary, and `page - 1 === 0` falls into the falsy branch at line 24, deleting the param rather than writing `page=0`.
- **`Countdown`** (`IncidentDetail.jsx:30-44`) has no stale closure — `setNow(Date.now())` reads the clock inside the tick and `to` is read during render, so the empty dep array is correct.
- **`AuthForm` validation** and the API-error → field-error mapping, **`ProtectedRoute`**'s loading/auth/admin ordering, and **`ErrorBoundary`** are all sound.
- **Configs**: `vite.config.js` is fine (tests import `describe`/`it` explicitly, so no `globals: true` needed); `eslint.config.js` scopes Node globals correctly to `src/tests/**` and `e2e/**`; `ci.yml` runs `vitest run`, not watch mode. One small thing: the `~/.cache/mongodb-binaries` cache path (`ci.yml:24`) probably doesn't match where mongodb-memory-server v12 actually downloads to (`node_modules/.cache/mongodb-binaries`), making the cache a silent no-op — setting `MONGOMS_DOWNLOAD_DIR: ~/.cache/mongodb-binaries` as a job env var makes the path correct by construction. CI still passes either way.

Out of scope but worth one line: the demo credentials at `AuthForm.jsx:110-114` ship to anyone who loads the login page. The working tree already removes them — just make sure that lands.

---

## Verdict

**Merge after fixes.** The frontend is in good shape — consistent internal style, genuine loading/empty/error states on every view, sensible query keys, and the escalation fix gets the hard part (the atomic claim) right under a step that can now jump. Three things must change before this merges: finding #1, because an escalation policy that silently stops paging is the one bug class this product cannot ship, and whichever way it is resolved the decision needs to be visible in the committed code and tests rather than only in the working tree; finding #2, because 10-second polling makes it a near-certainty that a responder watches the incident list vanish; and finding #3, because a false "nobody on call" is worse than no answer. Findings #4-#6 are small edits in files already being touched. The rest can follow.
