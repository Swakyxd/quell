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
5. **How I verified it:** reproduced first with *"never escalates to the person who is already assigned"* in `server/tests/integration/escalation.test.js` (failed before the fix: the incident stayed assigned to Bob).
6. **Final outcome and commit:**
7. **Screenshots:**
   - Prompt: ![Activity 4 prompt](screenshots/code0-activity-4-prompt.png)
   - Code0's response: _to add_ (`screenshots/code0-activity-4-result.png`)
