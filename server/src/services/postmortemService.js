const Incident = require('../models/Incident');
const IncidentEvent = require('../models/IncidentEvent');
const AppError = require('../utils/AppError');
const clock = require('../utils/clock');

/**
 * Pure: build a post-mortem draft from a resolved incident (with service, acknowledgedBy and
 * resolvedBy populated) and its timeline (with actor populated).
 */
function buildDraft(incident, timeline) {
  const durationMinutes = Math.round((incident.resolvedAt - incident.createdAt) / 60000);
  return {
    summary: {
      title: incident.title,
      service: incident.service?.name,
      severity: incident.severity,
      startedAt: incident.createdAt,
      acknowledgedAt: incident.acknowledgedAt ?? null,
      resolvedAt: incident.resolvedAt,
      durationMinutes,
      alertCount: incident.alertCount,
      acknowledgedBy: incident.acknowledgedBy?.name ?? null,
      resolvedBy: incident.resolvedBy?.name ?? null,
    },
    timeline: timeline.map((e) => ({
      at: e.at,
      type: e.type,
      actor: e.actor?.name ?? 'system',
      message: e.message ?? '',
    })),
    rootCause: '',
    impact: '',
    actionItems: '',
    updatedAt: clock.now(),
  };
}

const POPULATE = [
  { path: 'service', select: 'name' },
  { path: 'acknowledgedBy', select: 'name' },
  { path: 'resolvedBy', select: 'name' },
];

/** Generate and store the draft. Called right after an incident is resolved. */
async function generate(incidentId) {
  const incident = await Incident.findById(incidentId).populate(POPULATE);
  const timeline = await IncidentEvent.find({ incident: incidentId })
    .sort({ at: 1, _id: 1 })
    .populate('actor', 'name');
  const postmortem = buildDraft(incident, timeline);
  await Incident.updateOne({ _id: incidentId }, { postmortem });
  return postmortem;
}

async function get(incidentId) {
  const incident = await Incident.findById(incidentId, 'postmortem status');
  if (!incident) throw new AppError(404, 'NOT_FOUND', 'Incident not found');
  if (!incident.postmortem)
    throw new AppError(404, 'NOT_FOUND', 'No post-mortem yet; resolve the incident first');
  return incident.postmortem;
}

/** Save the responder's edits to the free-text sections. The generated summary/timeline stay fixed. */
async function update(incidentId, { rootCause, impact, actionItems }) {
  const current = await get(incidentId);
  const postmortem = {
    ...current,
    ...(rootCause !== undefined && { rootCause }),
    ...(impact !== undefined && { impact }),
    ...(actionItems !== undefined && { actionItems }),
    updatedAt: clock.now(),
  };
  await Incident.updateOne({ _id: incidentId }, { postmortem });
  return postmortem;
}

module.exports = { buildDraft, generate, get, update };
