const Incident = require('../models/Incident');
const IncidentEvent = require('../models/IncidentEvent');
const Service = require('../models/Service');
const User = require('../models/User');
const clock = require('../utils/clock');

/**
 * Pure: where does escalation go after `step`?
 * escalationStep counts across repeats, so with 3 steps and repeatCount 1 the steps run
 * 0,1,2,3,4,5 and the user for step n is steps[n % 3]. Total runs = steps × (repeatCount + 1).
 *
 * `assignee` is who currently holds the incident, and steps naming them are skipped. The step
 * counter indexes the policy but the assignee does not: ingest takes the first assignee from the
 * on-call shift, so an incident can sit at step 0 (Alice) while Bob is the one paged, and step+1
 * then lands back on Bob. Escalating to the person who already failed to acknowledge pages nobody
 * new, so the step is only a starting point — the first step held by someone else wins.
 * @returns {{ exhausted: true } | { exhausted: false, step: number, user: object, nextEscalationAt: Date }}
 */
function nextEscalation(policy, step, now, assignee = null) {
  const steps = policy?.steps ?? [];
  const total = steps.length * ((policy?.repeatCount ?? 0) + 1);
  for (let next = step + 1; next < total; next++) {
    const { user, waitMinutes } = steps[next % steps.length];
    // String() not .equals(): assignee may be null, and `user` is an ObjectId here but a plain
    // value when nextEscalation is called directly.
    if (assignee && String(user) === String(assignee)) continue;
    return {
      exhausted: false,
      step: next,
      user,
      nextEscalationAt: new Date(now.getTime() + waitMinutes * 60_000),
    };
  }
  return { exhausted: true };
}

/** Escalate one due incident. Returns false if another worker (or an acknowledge) got there first. */
async function escalateOne(incident, now) {
  const service = await Service.findById(incident.service).populate('escalationPolicy');
  const next = nextEscalation(
    service?.escalationPolicy,
    incident.escalationStep,
    now,
    incident.assignee,
  );

  const changes = next.exhausted
    ? { nextEscalationAt: null }
    : { escalationStep: next.step, assignee: next.user, nextEscalationAt: next.nextEscalationAt };

  // The claim: match on the step we read. If two workers run at once, or someone acknowledges in
  // between, only one update matches and the others become no-ops. No double escalation.
  const claimed = await Incident.findOneAndUpdate(
    {
      _id: incident._id,
      status: 'triggered',
      escalationStep: incident.escalationStep,
      nextEscalationAt: { $lte: now },
    },
    changes,
  );
  if (!claimed) return false;

  if (next.exhausted) {
    await IncidentEvent.create({
      incident: incident._id,
      type: 'escalation_exhausted',
      at: now,
      message: 'Escalation policy exhausted; nobody acknowledged',
    });
  } else {
    const user = await User.findById(next.user, 'name');
    await IncidentEvent.create({
      incident: incident._id,
      type: 'escalated',
      at: now,
      message: `Not acknowledged in time; escalated to ${user?.name ?? 'unknown user'} (step ${next.step + 1})`,
    });
  }
  return true;
}

/**
 * Escalate every triggered incident whose nextEscalationAt has passed. Safe to run concurrently.
 * @returns {Promise<number>} how many incidents were escalated
 */
async function runDue(now = clock.now()) {
  const due = await Incident.find({ status: 'triggered', nextEscalationAt: { $lte: now } })
    .sort({ nextEscalationAt: 1 })
    .limit(100); // ponytail: 100 per tick; a backlog drains over a few ticks
  let escalated = 0;
  for (const incident of due) if (await escalateOne(incident, now)) escalated++;
  return escalated;
}

module.exports = { nextEscalation, escalateOne, runDue };
