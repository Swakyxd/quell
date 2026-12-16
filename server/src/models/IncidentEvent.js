const mongoose = require('mongoose');

const EVENT_TYPES = [
  'triggered',
  'alert_grouped',
  'assigned',
  'escalated',
  'escalation_exhausted',
  'acknowledged',
  'note',
  'resolved',
];

// Append-only timeline. actor = null means the system did it.
const incidentEventSchema = new mongoose.Schema({
  incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true },
  type: { type: String, enum: EVENT_TYPES, required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  message: { type: String, maxlength: 2000 },
  at: { type: Date, required: true },
});

incidentEventSchema.index({ incident: 1, at: 1 });

module.exports = mongoose.model('IncidentEvent', incidentEventSchema);
module.exports.EVENT_TYPES = EVENT_TYPES;
