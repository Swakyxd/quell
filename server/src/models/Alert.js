const mongoose = require('mongoose');
const { SEVERITIES } = require('./Incident');

const alertSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    fingerprint: { type: String, required: true },
    dedupKey: { type: String },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    severity: { type: String, enum: SEVERITIES, required: true },
    source: { type: String, trim: true, maxlength: 100 },
    payload: { type: mongoose.Schema.Types.Mixed }, // raw details from the sender; body is capped at 100 KB
    receivedAt: { type: Date, required: true },
    incident: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: true,
      index: true,
    },
  },
  {
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

module.exports = mongoose.model('Alert', alertSchema);
