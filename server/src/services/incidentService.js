const Incident = require('../models/Incident');
const IncidentEvent = require('../models/IncidentEvent');
const Alert = require('../models/Alert');
const AppError = require('../utils/AppError');
const clock = require('../utils/clock');
const { ALLOWED_FROM, canTransition } = require('../utils/transitions');
const postmortemService = require('./postmortemService');
const escalationService = require('./escalationService');
const User = require('../models/User');

const POPULATE = [
  { path: 'service', select: 'name' },
  { path: 'assignee', select: 'name email' },
  { path: 'acknowledgedBy', select: 'name' },
  { path: 'resolvedBy', select: 'name' },
];

// The detail page also shows the service's escalation ladder, with each step's person by name.
const DETAIL_POPULATE = [
  {
    path: 'service',
    select: 'name escalationPolicy',
    populate: {
      path: 'escalationPolicy',
      select: 'name steps repeatCount',
      populate: { path: 'steps.user', select: 'name' },
    },
  },
  ...POPULATE.slice(1),
];

async function findOr404(id) {
  const incident = await Incident.findById(id);
  if (!incident) throw new AppError(404, 'NOT_FOUND', 'Incident not found');
  return incident;
}

/** Paginated list, newest first. `assignee: 'me'` filters to the current user. */
async function list({ status, service, severity, assignee, q, page, limit }, user) {
  const filter = {};
  if (status === 'open') filter.isOpen = true;
  else if (status) filter.status = status;
  if (service) filter.service = service;
  if (severity) filter.severity = severity;
  if (assignee === 'me') filter.assignee = user._id;
  // Escape the search text: user input must never become a regular expression (ReDoS).
  if (q) filter.title = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

  const [items, total] = await Promise.all([
    Incident.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(POPULATE),
    Incident.countDocuments(filter),
  ]);
  return { items, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
}

/** One incident with its full timeline and its 50 most recent alerts. */
async function get(id) {
  const incident = await Incident.findById(id).populate(DETAIL_POPULATE);
  if (!incident) throw new AppError(404, 'NOT_FOUND', 'Incident not found');
  const [timeline, alerts] = await Promise.all([
    IncidentEvent.find({ incident: id }).sort({ at: 1, _id: 1 }).populate('actor', 'name'),
    Alert.find({ incident: id }).sort({ receivedAt: -1 }).limit(50),
  ]);
  return { incident, timeline, alerts };
}

/**
 * Apply a state change atomically: the status condition is part of the update filter, so two
 * people clicking Resolve at once can't both succeed, and an illegal move returns 409.
 */
async function transition(id, action, changes) {
  const updated = await Incident.findOneAndUpdate(
    { _id: id, status: { $in: ALLOWED_FROM[action] } },
    changes,
    { returnDocument: 'after' },
  );
  if (updated) return updated;
  const current = await findOr404(id);
  throw new AppError(
    409,
    'INVALID_TRANSITION',
    `Cannot ${action} an incident that is ${current.status}`,
  );
}

/** Acknowledge: only the assignee or an admin (or anyone, if nobody is assigned). Stops escalation. */
async function acknowledge(id, user) {
  const incident = await findOr404(id);
  if (!canTransition(incident.status, 'acknowledge')) {
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `Cannot acknowledge an incident that is ${incident.status}`,
    );
  }
  const isAssignee = !incident.assignee || incident.assignee.equals(user._id);
  if (!isAssignee && user.role !== 'admin') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only the assignee or an admin can acknowledge this incident',
    );
  }

  const now = clock.now();
  const updated = await transition(id, 'acknowledge', {
    status: 'acknowledged',
    acknowledgedAt: now,
    acknowledgedBy: user._id,
    nextEscalationAt: null,
  });
  await IncidentEvent.create({ incident: id, type: 'acknowledged', actor: user._id, at: now });
  return updated;
}

/**
 * Resolve: any signed-in user. Closes the incident, so the next matching alert opens a new one,
 * and generates the post-mortem draft from the timeline.
 */
async function resolve(id, user) {
  const now = clock.now();
  const updated = await transition(id, 'resolve', {
    status: 'resolved',
    isOpen: false,
    resolvedAt: now,
    resolvedBy: user._id,
    nextEscalationAt: null,
  });
  await IncidentEvent.create({ incident: id, type: 'resolved', actor: user._id, at: now });
  updated.postmortem = await postmortemService.generate(id);
  return updated;
}

/** Add a free-text note to the timeline (allowed in any status, e.g. after resolving). */
async function addNote(id, user, message) {
  await findOr404(id);
  return IncidentEvent.create({
    incident: id,
    type: 'note',
    actor: user._id,
    message,
    at: clock.now(),
  });
}

/** Only the person holding an incident, or an admin, can hand it on. */
function assertCanHandOff(incident, user, verb) {
  const holds = incident.assignee && incident.assignee.equals(user._id);
  if (!holds && user.role !== 'admin')
    throw new AppError(403, 'FORBIDDEN', `Only the assignee or an admin can ${verb} this incident`);
}

/** "Escalate now": move a triggered incident to the next person without waiting for the timer. */
async function escalateNow(id, user) {
  const incident = await findOr404(id);
  if (incident.status !== 'triggered')
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `Cannot escalate an incident that is ${incident.status}`,
    );
  assertCanHandOff(incident, user, 'escalate');
  const claimed = await escalationService.escalateOne(incident, clock.now(), { by: user });
  if (!claimed)
    throw new AppError(409, 'CONFLICT', 'The incident changed meanwhile; reload and try again');
  return findOr404(id);
}

/** Hand an open incident to someone else. The escalation timer keeps running. */
async function reassign(id, user, userId) {
  const incident = await findOr404(id);
  if (!incident.isOpen)
    throw new AppError(409, 'INVALID_TRANSITION', 'Cannot reassign a resolved incident');
  assertCanHandOff(incident, user, 'reassign');
  const target = await User.findById(userId, 'name');
  if (!target) throw new AppError(400, 'VALIDATION', 'That user does not exist');
  if (incident.assignee?.equals(target._id))
    throw new AppError(409, 'CONFLICT', `${target.name} already holds this incident`);

  const updated = await Incident.findOneAndUpdate(
    { _id: id, isOpen: true, assignee: incident.assignee ?? null },
    { assignee: target._id },
    { returnDocument: 'after' },
  );
  if (!updated)
    throw new AppError(409, 'CONFLICT', 'The incident changed meanwhile; reload and try again');
  await IncidentEvent.create({
    incident: id,
    type: 'assigned',
    actor: user._id,
    message: `Reassigned to ${target.name} by ${user.name}`,
    at: clock.now(),
  });
  return updated;
}

module.exports = { list, get, acknowledge, resolve, addNote, escalateNow, reassign };
