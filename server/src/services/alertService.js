const Incident = require('../models/Incident');
const Alert = require('../models/Alert');
const IncidentEvent = require('../models/IncidentEvent');
const Service = require('../models/Service');
const { currentFor } = require('./oncallService');
const fingerprint = require('../utils/fingerprint');
const clock = require('../utils/clock');

/**
 * Attach an alert to the open incident for this fingerprint, if there is one.
 * One atomic findOneAndUpdate: the database does the increment, so 20 simultaneous alerts each
 * add 1 instead of all reading alertCount=1 and all writing 2.
 * Matching on isOpen (not status) keeps collecting alerts on an acknowledged incident, while a
 * resolved one is left alone so the next alert opens a fresh incident.
 */
const groupIntoOpenIncident = (serviceId, fp, now) =>
  Incident.findOneAndUpdate(
    { service: serviceId, fingerprint: fp, isOpen: true },
    { $inc: { alertCount: 1 }, $set: { lastAlertAt: now } },
    { returnDocument: 'after' },
  );

/** Open a new incident, assigned to whoever is on call, with the first escalation scheduled. */
async function openIncident({ serviceId, fp, title, severity, now }) {
  const [{ user: assignee, source: assignedFrom }, service] = await Promise.all([
    currentFor(serviceId, now),
    Service.findById(serviceId).populate('escalationPolicy'),
  ]);

  // Escalation is driven by the policy, not by who is on call: step 0's wait is how long the
  // assignee has to acknowledge. No policy = nothing to escalate to.
  const firstWait = service?.escalationPolicy?.steps[0]?.waitMinutes;
  const incident = await Incident.create({
    service: serviceId,
    fingerprint: fp,
    title,
    severity,
    status: 'triggered',
    assignee: assignee?.id,
    escalationStep: 0,
    nextEscalationAt: firstWait ? new Date(now.getTime() + firstWait * 60_000) : null,
    lastAlertAt: now,
  });

  const events = [{ incident: incident._id, type: 'triggered', at: now }];
  if (assignee) {
    events.push({
      incident: incident._id,
      type: 'assigned',
      at: now,
      message: `Assigned to ${assignee.name} (on call by ${assignedFrom})`,
    });
  }
  await IncidentEvent.insertMany(events);

  return incident;
}

/**
 * Ingest one alert for a service and group it into an incident.
 * @param {object} input
 * @param {string} input.serviceId  service the API key belongs to
 * @param {string} input.title
 * @param {'critical'|'high'|'medium'|'low'} input.severity
 * @param {string} [input.source]
 * @param {string} [input.dedupKey]
 * @param {object} [input.details]  raw payload, stored on the Alert
 * @returns {Promise<{ incident: object, alert: object, deduplicated: boolean }>}
 */
async function ingest({ serviceId, title, severity, source, dedupKey, details }) {
  const now = clock.now();
  const fp = fingerprint({ serviceId, title, severity, dedupKey });

  let incident = await groupIntoOpenIncident(serviceId, fp, now);
  let deduplicated = Boolean(incident);

  if (!incident) {
    try {
      incident = await openIncident({ serviceId, fp, title, severity, now });
    } catch (err) {
      // The race: 20 identical alerts can all miss the lookup above and all try to create an
      // incident. The unique partial index on { service, fingerprint } where isOpen lets exactly
      // one win; the rest get duplicate-key 11000. That error is the proof the incident now
      // exists, so retrying the atomic update once finds the winner. Result: 1 incident,
      // alertCount 20, no failed requests. The database is the lock, so no transaction or
      // application-level mutex.
      if (err.code !== 11000) throw err;
      incident = await groupIntoOpenIncident(serviceId, fp, now);
      // Only if the winner was resolved in the milliseconds between its create and our retry;
      // rare enough to surface as an error the sender can retry rather than loop here.
      if (!incident) throw err;
      deduplicated = true;
    }
  }

  // No timeline event for a grouped alert: a flapping check would bury the real timeline.
  // alertCount and lastAlertAt carry that information instead.
  const alert = await Alert.create({
    service: serviceId,
    fingerprint: fp,
    dedupKey,
    title,
    severity,
    source,
    payload: details,
    receivedAt: now,
    incident: incident._id,
  });

  return { incident, alert, deduplicated };
}

module.exports = { ingest };
