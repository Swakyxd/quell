# Activity 1: Generate the four models (Planned mode)

> Exported from Code0's local session history (`frigga.code0/agent-sessions`). Prompts and Code0's replies are verbatim; tool *results* are omitted and anything resembling a secret is redacted.

### Prompt

```text
Read server/src/models/User.js to learn this project's conventions (CommonJS, Mongoose,
timestamps, toJSON transform that removes __v, exported enums).

Create 4 new Mongoose models in server/src/models/, following the same conventions:

1. Service.js
   - name: String, required, unique, trimmed, max 80
   - description: String, optional, max 500
   - escalationPolicy: ObjectId ref 'EscalationPolicy', optional
   - reopenWindowMinutes: Number, default 10, min 0, max 1440

2. ApiKey.js
   - name: String, required (a label like "prod-datadog")
   - prefix: String, required (first 8 characters of the key, safe to display)
   - keyHash: String, required, unique, select: false (SHA-256 hex of the full key; the full key is never stored)
   - service: ObjectId ref 'Service', required
   - lastUsedAt: Date
   - revokedAt: Date (null means active)
   - toJSON must also remove keyHash

3. EscalationPolicy.js
   - name: String, required, unique, trimmed
   - steps: array of sub-documents { order: Number, user: ObjectId ref 'User' required,
     waitMinutes: Number required, min 1, max 1440 } with _id: false
   - steps must contain at least 1 item (custom validator with a clear message)
   - repeatCount: Number, default 0, min 0, max 5

4. Shift.js
   - service: ObjectId ref 'Service', required
   - user: ObjectId ref 'User', required
   - startsAt: Date, required
   - endsAt: Date, required, with a validator that endsAt is after startsAt
   - compound index { service: 1, startsAt: 1 }
   - Do NOT check for overlapping shifts in the model; that belongs in a service function.

Only create these 4 files. Do not create routes, controllers or tests.
Use async functions only if you add any middleware hooks (Mongoose 9 removed next() in pre hooks).
```

<details><summary>Code0 actions (8 tool calls, results omitted)</summary>

- `Read` `server/src/models/User.js`
- `mcp__fs__list_dir` `server/src/models`
- `Write` `server/src/models/Service.js`
- `Write` `server/src/models/ApiKey.js`
- `Write` `server/src/models/EscalationPolicy.js`
- `Write` `server/src/models/Shift.js`
- `Bash` `cd server && node -e " ['Service','ApiKey','EscalationPolicy','Shift'].forEach(m => { const M = require('./src/models/'+m); console.log(m, 'ok:', Object.keys(M.`
- `Bash` `node -e " const EP = require('./src/models/EscalationPolicy'); const Shift = require('./src/models/Shift'); const mongoose = require('mongoose'); const id = new`

</details>

### Code0's reply

I'll read the existing model to match conventions first.Creating 4 model files in `server/src/models/` — no other changes.4 files created. All compile, both custom validators fire (empty `steps` rejected, `endsAt` before `startsAt` rejected).

Two things worth knowing:

- **`Shift.endsAt` validator uses `function`, not an arrow** — it needs `this.startsAt`. That means it runs on `save()`/`create()` but *not* on `findOneAndUpdate`, where `this` is the query. If you add shift editing later, either re-save the doc or re-check the dates in the service function.
- No `next()` anywhere — no hooks were needed, so nothing to port for Mongoose 9.

Skipped: overlap checks (yours, in a service function), `ROLES`-style exported enums (none of these four has a fixed value set yet), and `unique` on `{service, user, startsAt}` — add when you find duplicate shifts getting created.
