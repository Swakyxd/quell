const mongoose = require('mongoose');

const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const STATUSES = ['triggered', 'acknowledged', 'resolved'];
const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

const incidentSchema = new mongoose.Schema(
  {
    service: { ...ref('Service'), required: true },
    fingerprint: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    severity: { type: String, enum: SEVERITIES, required: true },
    status: { type: String, enum: STATUSES, default: 'triggered' },
    // true while triggered or acknowledged. A partial index can't filter on "status != resolved",
    // so this boolean lets the unique index below guarantee one open incident per fingerprint.
    isOpen: { type: Boolean, default: true },
    alertCount: { type: Number, default: 1, min: 1 },
    lastAlertAt: { type: Date },
    assignee: ref('User'),
    escalationStep: { type: Number, default: 0 },
    nextEscalationAt: { type: Date, default: null },
    acknowledgedAt: Date,
    acknowledgedBy: ref('User'),
    resolvedAt: Date,
    resolvedBy: ref('User'),
    postmortem: { type: mongoose.Schema.Types.Mixed },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

// The database itself guarantees at most one OPEN incident per service + fingerprint, even when
// 20 identical alerts arrive at the same instant. Resolved incidents are outside the index.
incidentSchema.index(
  { service: 1, fingerprint: 1 },
  {
    unique: true,
    partialFilterExpression: { isOpen: true },
    name: 'one_open_incident_per_fingerprint',
  },
);
// The escalation worker's query: triggered incidents whose escalation time has passed.
incidentSchema.index({ status: 1, nextEscalationAt: 1 });
incidentSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Incident', incidentSchema);
module.exports.SEVERITIES = SEVERITIES;
module.exports.STATUSES = STATUSES;
