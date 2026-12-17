# Quell

**Quell turns a flood of monitoring alerts into a few tracked incidents.** It assigns each incident to the engineer on call, escalates it when nobody responds, and reports how fast the team reacts (MTTA and MTTR).

**Live demo:** https://quell-tau.vercel.app (API: https://quell-api.onrender.com/api/health)
The demo login is sent with the submission email. The API runs on Render's free plan, so the first request after a quiet period can take about 50 seconds while it wakes up.

![Dashboard](docs/screenshots/app-dashboard.png)

## The problem

When something breaks in production, monitoring tools such as Datadog, Grafana or uptime checks fire the same alert again and again. A database timeout can produce 50 alerts in a minute. If every alert pages someone, the on-call engineer is buried in notifications, real problems get lost in the noise, and nobody can tell afterwards how long the outage really lasted.

Quell sits between the monitoring tools and the team:

1. **It groups duplicate alerts.** Repeats of the same alert, for the same service and severity, join one open incident instead of creating new ones. In the demo, 50 alerts become 3 incidents.
2. **It assigns an owner.** Each incident goes to whoever is on call for that service right now, according to the shift schedule.
3. **It escalates.** If the incident isn't acknowledged in time, it moves to the next person on the service's escalation policy.
4. **It measures and learns.** It tracks MTTA (mean time to acknowledge) and MTTR (mean time to resolve), and drafts a post-mortem from the incident's timeline when the incident is resolved.

## Features

| Area                              | What you can do                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Alert ingestion**               | Monitoring tools `POST /api/alerts` with a per-service API key. Duplicates are grouped by fingerprint (service + normalised title + severity, or the sender's own `dedupKey`). This is safe when identical alerts arrive at the same moment: 20 parallel alerts produce exactly 1 incident.                                                                                                                                                                                 |
| **Incidents**                     | A list with title search and filters (status, severity, service, "assigned to me") kept in the URL, plus pagination. The detail page shows the timeline, grouped alerts, notes, the escalation ladder and a live countdown. The holder (or an admin) can **escalate now** instead of waiting, or **reassign** the incident to anyone; both are logged on the timeline. It refreshes every 10 s, so new alerts appear without reloading.                                     |
| **Acknowledge and resolve**       | A strict state machine: triggered → acknowledged → resolved. Invalid moves return `409`. Only the assignee or an admin can acknowledge. If two people click Resolve at the same moment, exactly one succeeds.                                                                                                                                                                                                                                                               |
| **On-call and escalation**        | Shifts per service, which can't overlap. Escalation policies are ordered steps with wait times and an optional repeat. A background worker escalates overdue incidents, never re-pages the person who already has the incident, and can't double-escalate when two workers run at once.                                                                                                                                                                                     |
| **Duty rail**                     | A sidebar on every page shows who holds the pager for each service right now, because in an on-call tool that is the one fact worth seeing everywhere. On phones it folds into a top bar without the roster.                                                                                                                                                                                                                                                                |
| **Dashboard**                     | Leads with the week in one line, e.g. "50 alerts became 3 incidents", drawn as one tick per alert funnelling into one block per incident. Below that: MTTA, MTTR, open incidents and % of alerts collapsed; two charts for the last 7 days (incidents per day by severity, and mean time to acknowledge per day, in the viewer's own time zone, drawn without a chart library); a triage list of open incidents, each showing who holds it and a live escalation countdown. |
| **Dark mode**                     | A toggle in the sidebar; with no saved choice it follows the operating system. The colour names are re-pointed in CSS, so components needed no dark-specific classes.                                                                                                                                                                                                                                                                                                       |
| **Post-mortems**                  | Drafted automatically on resolve (summary, impact window, timeline). Root cause, impact and action items can be edited.                                                                                                                                                                                                                                                                                                                                                     |
| **Services and API keys** (admin) | Create services and generate API keys. A key is shown **once**, and only its SHA-256 hash is stored. Keys can be revoked.                                                                                                                                                                                                                                                                                                                                                   |
| **Accounts**                      | Register and log in with JWT. There are two roles: `admin` (configuration) and `responder`. Registering always creates a responder. The sign-in page lists the demo accounts; picking one fills in the email only, so the password never appears in the app or the repo.                                                                                                                                                                                                    |

| Incidents                                           | Incident detail                                              |
| --------------------------------------------------- | ------------------------------------------------------------ |
| ![Incidents](docs/screenshots/app-incidents.png)    | ![Incident detail](docs/screenshots/app-incident-detail.png) |
| **Post-mortem**                                     | **API key, shown once**                                      |
| ![Post-mortem](docs/screenshots/app-postmortem.png) | ![API key](docs/screenshots/app-api-key.png)                 |
| **Sign in, with the demo account picker**           | **Dark mode**                                                |
| ![Sign in](docs/screenshots/app-login.png)          | ![Dark mode](docs/screenshots/app-dark.png)                  |

## Technologies

| Layer    | Stack                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Database | **MongoDB** Atlas, **Mongoose** 9                                                                                                         |
| Backend  | **Node.js** 22+, **Express** 5, Zod (validation), jsonwebtoken + bcryptjs, helmet, express-rate-limit                                     |
| Frontend | **React** 19, Vite, React Router, TanStack Query (caching and polling), Tailwind CSS 4                                                    |
| Testing  | `node:test` + supertest + mongodb-memory-server (API), Vitest + React Testing Library (UI), playwright-core (end-to-end, in local Chrome) |
| Tooling  | ESLint, Prettier, GitHub Actions CI, Render (API), Vercel (frontend)                                                                      |

## Architecture

```
 Monitoring tool ──x-api-key──►┐
                               │   Express API (Render)               MongoDB Atlas
 React app (Vercel) ──JWT─────►├─► routes → validate (Zod) →  ──────►  users, services,
   TanStack Query, polls 10 s  │   controllers → services → models      apikeys, policies,
                               │          │                             shifts, alerts,
                               │   escalation worker (every 30 s) ────►  incidents, events
                               └─ errorHandler → { error: { code, message } }
```

The backend is layered, and each layer has one job:

```
server/src/
  routes/        URL → middleware chain → controller
  middlewares/   auth (JWT), apiKeyAuth, requireRole, validate (Zod), rate limits, errorHandler
  controllers/   read the request, call a service, send the response (a few lines each)
  services/      all business logic: alert dedup, incident state changes, escalation, metrics, post-mortems
  models/        Mongoose schemas and indexes
  validators/    Zod schemas for every request body and query
  jobs/          escalation worker loop
  utils/         fingerprint, state machine (transitions), clock (frozen in tests), AppError
client/src/
  api/           fetch wrapper (auth header, error shape, 401 → logout) + one hook per endpoint
  pages/         Dashboard, Incidents, IncidentDetail, Postmortem, Services, AuthForm
  components/    Layout, ProtectedRoute, ErrorBoundary, badges, loading/empty/error states
```

### Key design decisions

- **Duplicate grouping is protected by the database, not the code.** A unique partial index allows only one _open_ incident per `{service, fingerprint}`. Ingest first tries an atomic `findOneAndUpdate` with `$inc`. If that finds nothing, it creates an incident. When two requests race to create the same incident, the loser gets a duplicate-key error (`11000`) and retries the update. Checking first and creating afterwards in two steps would create duplicates under load.
- **State changes are race-safe.** Acknowledge and resolve put the allowed starting states in the update filter, so the database decides which of two simultaneous requests wins. The escalation worker uses the same idea: it claims an incident by `escalationStep` and `nextEscalationAt`, so two workers, or a slow worker holding an old copy, can't escalate the same incident twice.
- **Errors have one shape.** Every error becomes `{ error: { code, message, details? } }` with the right status code: `400` validation (field by field), `401`, `403`, `404`, `409` duplicate or invalid transition, `429` rate limit. Unexpected errors return a generic `500` and are logged on the server.
- **Security.** Passwords are hashed with bcrypt and never returned. API keys are stored only as SHA-256 hashes. The JWT algorithm is pinned to HS256, and the secret must be at least 32 characters. Roles are read from the database on every request. There are rate limits on login and register, and on alerts both per IP and per service. Helmet sets security headers, and the frontend has a CSP.

### API overview

| Method and path                                                                                                                   | Auth                  | Purpose                                                        |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------- |
| `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`                                                             | none / none / JWT     | Accounts                                                       |
| `POST /api/alerts`                                                                                                                | API key               | Ingest an alert (`201` new incident, `202` grouped)            |
| `GET /api/incidents`, `GET /api/incidents/:id`                                                                                    | JWT                   | List (`q` title search, filters, pagination) and detail        |
| `POST /api/incidents/:id/acknowledge`, `/resolve`, `/notes`                                                                       | JWT                   | Work an incident                                               |
| `POST /api/incidents/:id/escalate`, `/reassign`                                                                                   | JWT (holder or admin) | Escalate now; hand to another user                             |
| `GET /api/users`                                                                                                                  | JWT                   | Names for the reassign picker (no password hashes)             |
| `GET`, `PUT /api/incidents/:id/postmortem`                                                                                        | JWT                   | Post-mortem                                                    |
| `GET /api/metrics/summary?from=&to=`                                                                                              | JWT                   | MTTA, MTTR, counts, noise reduction                            |
| `GET /api/metrics/daily?from=&to=&tz=`                                                                                            | JWT                   | Per-day incidents by severity, alerts and MTTA, for the charts |
| `GET /api/oncall/current?service=`                                                                                                | JWT                   | Who is on call                                                 |
| `/api/services`, `/api/services/:id/api-keys`, `/api/services/:id/shifts`, `/api/escalation-policies`, `DELETE /api/api-keys/:id` | JWT (writes: admin)   | Configuration                                                  |

## Setup and installation

**Requirements:** Node.js 22 or newer, and a MongoDB database (a free MongoDB Atlas cluster works).

```bash
git clone https://github.com/Swakyxd/quell.git
cd quell
cd server && npm install && cd ..
cd client && npm install && cd ..
cp server/.env.example server/.env
```

Edit `server/.env`:

| Variable        | Value                                                       |
| --------------- | ----------------------------------------------------------- |
| `MONGODB_URI`   | Your connection string, ending in `/quell?...`              |
| `JWT_SECRET`    | At least 32 random characters: `openssl rand -hex 32`       |
| `SEED_PASSWORD` | Any password of at least 8 characters for the demo accounts |
| `RUN_WORKER`    | `true` to run the escalation worker inside the API          |

Then load the demo data. This **wipes the database** and creates 8 people in two on-call teams, 5 services, 2 escalation policies, 5 weeks of shifts, and a week of incident history. The history is replayed through the app's own code (alert ingestion, the escalation worker, acknowledge, resolve, post-mortems) with the clock set to the past, so the timelines, MTTA/MTTR and post-mortems are real rather than hand-written:

```bash
cd server && npm run seed
```

Demo accounts, all with your `SEED_PASSWORD`: `admin@quell.dev` (admin); payments team `alice@`, `bob@`, `carol@quell.dev`; platform team `dev@`, `esha@`, `farhan@`, `grace@quell.dev` (responders).

## Running the application

In two terminals:

```bash
cd server && npm run dev       # API on http://localhost:4000 (restarts on change)
cd client && npm run dev       # app on http://localhost:5173 (proxies /api to :4000)
```

Open http://localhost:5173 and log in as `admin@quell.dev`. To see the core workflow, send a burst of 50 alerts and watch them become 3 incidents:

```bash
cd server && npm run simulate                                        # local API
cd server && API_URL=https://quell-api.onrender.com npm run simulate  # live demo
```

Leave an incident unacknowledged for 5 minutes and it escalates to the next person on the policy. The worker runs every 30 s, either via `RUN_WORKER=true` or separately with `npm run worker`.

## Testing

| Suite                 | Command                                                 | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API (93 tests)        | `cd server && npm test`                                 | Auth, validation and error shapes, dedup (including 20 parallel alerts → 1 incident), state machine and concurrent resolves, escalation (timing, repeats, exhaustion, double-worker and stale-worker races, never re-paging the assignee), metrics against hand-calculated values, post-mortems, API key hashing and revocation, rate limits, model validators. Also covers escalate-now, reassign and search (regex characters treated literally). Runs on an in-memory MongoDB replica set with a frozen clock. |
| UI (18 tests)         | `cd client && npm test`                                 | Login form validation and API errors, Acknowledge permissions, post-mortem editor reset between incidents, keeping data visible when a background refresh fails, the request layer (auth header, 401 → logout, network errors never log out).                                                                                                                                                                                                                                                                     |
| End-to-end (23 steps) | `cd client && E2E_PASSWORD=<SEED_PASSWORD> npm run e2e` | The whole workflow in a real Chrome against running servers: login, filters, search, notes, escalate now, reassign, acknowledge, resolve, post-mortem, create, use and revoke an API key, responder permissions, live polling, 404, phone width. Needs both servers running. It changes data, so re-seed afterwards.                                                                                                                                                                                              |
| Lint                  | `npm run lint` in each folder                           | ESLint and Prettier                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

GitHub Actions runs lint, the API tests, the UI tests and the production build on every push.

**Bugs found and fixed:** 12, each with its cause, fix and the test that now guards it, in [docs/bug-log.md](docs/bug-log.md). Several were caught by the end-to-end run, CI, or mutation testing, where I broke the code on purpose to check that the tests notice.

## AI development experience: Code0

I used the **Code0** VS Code extension throughout development. Code0 generated code, wrote tests, hunted bugs and reviewed the project. I treated everything it produced as a draft: I checked it against the spec, ran it against tests, and in several cases broke the code on purpose to check that Code0's tests actually catch problems. The full log, with prompts, screenshots, what I changed and how I verified it, is in **[docs/code0-log.md](docs/code0-log.md)**. The complete Code0 conversations, exported from its session history, are in [docs/code0-transcripts/](docs/code0-transcripts/).

| #   | Task                                                                                                     | Code0 feature                  | What I verified / changed                                                                                                                                                                                                                                                         | Outcome                                        |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1   | Generate the `Service`, `ApiKey`, `EscalationPolicy` and `Shift` Mongoose models from my data-model spec | Planned mode                   | Wrote 6 model tests. Found that the generated `Shift` validator rejects **every** update, because in an update query `this` is the Query, not the document. Also removed a redundant `order` field and added a missing index.                                                     | Models accepted after 3 fixes (bug #1)         |
| 2   | Implement race-safe alert ingestion and deduplication against acceptance tests I wrote first             | Planned mode                   | All 13 ingest tests pass. Mutation checks: the race-handling branch ran 19 times out of 20, and the tests fail if the retry or the unique index is removed. Corrected an overclaiming comment.                                                                                    | Core feature implemented by Code0 and verified |
| 3   | Write the escalation tests                                                                               | Test Writer                    | Broke the code twice on purpose. A wrong comparison (`>=` → `>`) was caught by 3 of Code0's tests. Removing the stale-copy guard was **not** caught, so I wrote the missing test.                                                                                                 | Test suite strengthened                        |
| 4   | Find and fix "escalated to the person already assigned"                                                  | Bug Hunter                     | Code0 traced the cause: the first assignee comes from the **shift**, but escalation steps through the **policy**. I wrote the reproduction test before the fix and added 5 edge-case tests to Code0's fix.                                                                        | Bug #9 fixed                                   |
| 5   | Security review and PR review of the whole app                                                           | Security Reviewer, PR Reviewer | 22 findings, each triaged: most applied with tests, 3 rejected with reasons, 1 deferred. Code0 found a hardcoded demo admin password and a real data-corruption bug in the post-mortem editor. I found that its rate-limit fix could still be bypassed, and fixed it differently. | Security hardening, bug #11 fixed              |

**What worked well:** Planned mode made Code0 show its plan before writing, so I could catch design problems early. Code0 was strongest when it had tests to work against, and as a reviewer: it found two real bugs I hadn't noticed.
**Where I had to step in:** generated code was confidently wrong in places (the `Shift` validator, an overclaiming comment), and Code0's own tests missed a race case. Code0 also opened my `.env` file during the security review, so I rotated the database password.

Claude Code was also used during development for planning, explaining the stack, and writing parts of the code, tests and documentation.

## Known limitations

- **Notifications are in-app only.** There's no SMS, email or push, so being "paged" means being assigned in the app. For the same reason, a policy where every step is the same person doesn't re-notify them (see the Code0 log, Activity 5).
- **Open self-registration.** Anyone can create a responder account. A real deployment would restrict this to the company's email domain or use invitations. Registration also reveals whether an email is already registered (`409`). Both are slowed by rate limiting.
- **No server-side logout.** A JWT stays valid until it expires (1 day). It's stored in `localStorage`; there's no XSS entry point today (React escapes everything, and there's no `innerHTML`), and the CSP limits scripts to the app's own origin.
- **Polling, not push.** The incident views refresh every 10 s rather than over WebSockets. The incident page shows the newest 50 grouped alerts.
- **Ingest isn't transactional.** If saving an alert fails after the incident's count was increased, `alertCount` can be 1 higher than the number of stored alerts.
- **The worker runs inside the API process** on Render's free plan. One instance is fine, and the claim filter makes several instances safe. The free plan sleeps after 15 minutes without traffic, so escalations pause while it's asleep, and the first request takes about 50 s to wake it.
- **First on-call person.** If someone other than the policy's first person is on shift, escalation skips straight past them to the next person, so the policy's first person is only paged on a repeat.
- **Shifts can't be edited.** To change one, delete it and create a new one.
- **Rate limits are kept in memory**, per instance. Several instances would need a shared store such as Redis.

## Project documents

- [docs/PHASES.md](docs/PHASES.md): the phased build plan and the decisions made along the way
- [docs/code0-log.md](docs/code0-log.md): Code0 activities in detail
- [docs/bug-log.md](docs/bug-log.md): every bug found, its cause and its regression test
