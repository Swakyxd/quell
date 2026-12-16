/**
 * The incident state machine in one place. Each action lists the statuses it is allowed from.
 * The system-driven transitions (new alert, escalation) never change status, so they are not here.
 */
const ALLOWED_FROM = {
  acknowledge: ['triggered'],
  resolve: ['triggered', 'acknowledged'],
};

const canTransition = (from, action) => (ALLOWED_FROM[action] ?? []).includes(from);

module.exports = { ALLOWED_FROM, canTransition };
