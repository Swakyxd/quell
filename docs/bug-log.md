# Bug log

Every bug found while building and testing, with how it was caught and what guards against it now.

| # | Symptom | Cause | Fix | Caught by / regression check |
| --- | --- | --- | --- | --- |
| 1 | Extending a shift (e.g. 17:00 → 20:00) was rejected as "endsAt must be after startsAt" | The Code0-generated Shift validator reads `this.startsAt`; in an update query `this` is the Query, so the value is `undefined` and every update fails | Shifts are immutable: changed by delete + create; documented in the model | Review of Code0 activity 1; throwaway update test |
| 2 | `currentFor()` crashed with `MissingSchemaError: EscalationPolicy` when run outside the API (scripts, worker) | `Service` references `EscalationPolicy` but never loaded that model; inside the API another file happened to load it | `Service.js` now requires `EscalationPolicy` | Running the on-call lookup from a script against Atlas |
| 3 | Code0's ingest comment claimed the 11000 retry was "guaranteed" to find the winning incident | Not true if the incident is resolved in the gap between create and retry | Comment corrected; the rare case surfaces as a retryable error | Review of Code0 activity 2 |
| 4 | Removing the escalation claim's `escalationStep` guard passed every test | Code0's tests only covered two workers at the same instant, which `nextEscalationAt` already blocks | Added "a slow worker holding a stale copy cannot escalate the incident again" | Mutation test during Code0 activity 3 |
| 5 | Users were logged out when navigating while a request was in flight (and would be whenever the API is briefly unreachable, e.g. Render waking up) | Session restore did `catch(() => tokenStore.clear())`, treating a cancelled or failed network request like an invalid session | Only a real 401 logs out (via `quell:unauthorized`); network errors keep the session | E2E run (`client/e2e/workflow.mjs`): token missing before step 9 |
| 6 | Right after choosing the "Open" filter, resolved incidents were still listed | `placeholderData` keeps the previous page on screen while the filtered query loads, with no visual difference | The table is dimmed while showing placeholder data | E2E step 3a now asserts no "resolved" rows under the Open filter |
| 7 | Filter dropdowns stretched full width and stacked | Shared `inputClass` includes `w-full`, which beat `w-auto` | Separate `selectClass` without `w-full` | E2E screenshot review |
| 8 | Dashboard scrolled sideways on phones (390 px) | Long incident titles in a flex row: `truncate` needs `min-w-0`, and grid items default to `min-width: auto` | `min-w-0` on the title and on `Card`; "time ago" hidden below `sm` | E2E step 11 (no horizontal scroll at 390 px) |
| 9 | Escalation can "escalate" to the person who is already assigned (seen on checkout-web: Bob on call → escalated to Bob) | _Open, reserved for Code0 activity 4 (Bug Hunter)_ | | Worker run against Atlas |
