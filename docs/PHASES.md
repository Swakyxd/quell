# Quell: phased build

Deadline: Thu 17 Dec, 9:00 pm (submit 8:30 pm). We start Wed 16 Dec morning, so Tuesday's slot from the original plan is gone and everything below is compressed into ~1.5 days.

**Rules for every phase**
- Claude writes code and runs tests. **You** commit and push (commands given at the end of each phase). Claude never pushes.
- Each phase ends with: tests green, a 5-minute "what we built and why" explanation for you, a commit.
- Tasks marked **[YOU + Code0]** are done by you in Code0, then Claude verifies. These become your 5 logged activities. Log each in `docs/code0-log.md` the same day, with a screenshot.

**Scope cuts vs the original plan** (because of the lost day)
- No `notifications` collection: escalations appear on the timeline, plus an "Assigned to me" filter.
- Reopen-on-flapping, repeat loops, Markdown export, Socket.io, dashboard chart: Future work.
- Shifts and policies: created via seed + API, shown read-only in the UI.

---

## Phase 0: Setup (Wed, ~45 min)
| Who | Task |
| --- | --- |
| You | Install Code0 in VS Code and sign in |
| You | Create a free MongoDB Atlas cluster, a DB user, allow your IP; copy the connection string |
| You | Create an empty public GitHub repo `quell` |
| Claude | `git init`, folder skeleton, `server/` package, ESLint + Prettier, `.gitignore`, `.env.example` |
| You | Copy `.env.example` to `server/.env`, paste the Atlas URI; first commit + push |

Done when: `npm run lint` passes and the repo is on GitHub. ✅ Done

## Phase 1: Backend foundation + auth (Wed, ~2 h)
- `app.js`, `config/env.js` (fail fast on missing vars), `config/db.js`
- `AppError`, `asyncHandler`, `validate` (Zod), `errorHandler`, `notFound`
- User model, register / login / me, `auth` + `requireRole` middlewares
- node:test + Supertest + mongodb-memory-server; auth tests (201, 400, 401, 409)
- ✅ Done. Changed from plan: Jest → built-in `node:test` (Jest's sandbox broke the MongoDB driver handshake on Node 26); no `asyncHandler` (Express 5 forwards async errors itself)

Done when: auth tests pass. Commit: `feat(auth): ...`

## Phase 2: Services, API keys, policies, shifts, on-call (Wed, ~2 h)
- **[YOU + Code0] Activity 1:** ask Code0 (Planned mode) to generate the `Service`, `ApiKey`, `EscalationPolicy`, `Shift` Mongoose models from the data-model table in the plan. Claude reviews against the plan (indexes, enums, validation).
- Claude: routes/controllers/services, API key create (shown once) + revoke, `oncallService.currentFor`, `scripts/seed.js`, tests incl. overlapping-shift rejection.
- ✅ Done: 33 tests green; Atlas seeded (demo logins `*@quell.dev` / password from `SEED_PASSWORD`, keys in `server/scripts/.demo-keys.json`, git-ignored).

## Phase 3: Alert ingest, dedup, incidents (Wed afternoon, ~3 h) ← the most important phase
- `apiKeyAuth`, `fingerprint`, `canTransition`
- `POST /api/alerts` with atomic `findOneAndUpdate` + unique partial index + 11000 retry
- **[YOU + Code0] Activity 2:** before Claude writes it, ask Code0's agent to draft `alertService.ingest` from the 8 dedup steps. Claude then runs the "20 parallel alerts → exactly 1 incident" test against it and fixes what breaks. You log what Code0 got right/wrong.
- Incidents: list (filters, pagination), detail + timeline, acknowledge, resolve, notes
- `scripts/simulate-alerts.js`

Done when: simulator's 50 alerts become 3 incidents; dedup, race, transition tests pass.
✅ Done: 60 tests green; on Atlas, 50 parallel alerts → 3 incidents (25/15/10), each assigned to the on-call user. Reopen-on-flapping cut (resolved incidents never reopen; next alert opens a new incident).

## Phase 4: Escalation worker, metrics, post-mortem (Wed evening, ~2.5 h)
- `clock` util, `escalationService.runDue` (claim by `escalationStep` in filter), `worker.js`, `RUN_WORKER` flag
- **[YOU + Code0] Activity 3:** Code0 Test Writer generates escalation tests. You break the logic on purpose and check they fail; Claude adds missed edge cases.
- Metrics aggregation (MTTA, MTTR, noise reduction), post-mortem draft on resolve

Done when: backend feature-complete, all server tests green.
✅ Built: escalation (setInterval instead of node-cron), metrics, post-mortem; 66 tests green; worker verified on Atlas.
🐞 Saved for Code0 Activity 4: escalation can "escalate" to the person already assigned (seen on checkout-web: Bob on call → escalated to Bob).

## Phase 5: Frontend (Wed night → Thu morning, ~4 h)
- Vite + React + Tailwind + React Router + TanStack Query + Axios
- `AuthContext`, `ProtectedRoute`, Axios interceptors (JWT, 401 logout)
- Pages: login/register, dashboard (stat cards, on-call card), incidents list (filters, 10 s polling), incident detail (ack/resolve/timeline/notes/countdown), post-mortem, services + API keys
- Loading / empty / error states, toasts, ErrorBoundary

Done when: full workflow works in the browser locally.
✅ Built: fetch wrapper instead of Axios; no separate On-call page (dashboard shows on-call per service). Lint + production build clean. Full workflow verified in real Chrome by `client/e2e/workflow.mjs`: 20/20 steps; it found bugs 5–8 in `docs/bug-log.md`.

## Phase 6: Bug bash + reviews (Thu, ~2 h)
- Manual workflow checklist, every bug → regression test + row in bug log
- **[YOU + Code0] Activity 4:** Bug Hunter on a real bug; write the failing test first
- **[YOU + Code0] Activity 5:** Security Reviewer on auth + API keys, PR Reviewer on the branch; apply valid findings, record rejected ones
- 2 React Testing Library tests, GitHub Actions CI

## Phase 7: Deploy (Thu, ~1.5 h)
- Render (API + worker via `RUN_WORKER=true`), Vercel (client), Atlas; seed live DB; check CORS and env vars

## Phase 8: Docs + submit (Thu, by 8:30 pm)
- README with all 9 required items, screenshots, demo GIF, Code0 section, bug log, known limitations
- Fresh-clone test, tag `v1.0.0` (you push), email Frigga Cloud

**If behind, cut in this order:** post-mortem page (keep API), services page UI (keep seed), React tests to 1. Never cut dedup, escalation, server tests, README, Code0 log.
