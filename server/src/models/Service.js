const mongoose = require('mongoose');
// Load the referenced model so populate('escalationPolicy') works in any process (API, worker, scripts).
require('./EscalationPolicy');

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    description: { type: String, maxlength: 500 },
    escalationPolicy: { type: mongoose.Schema.Types.ObjectId, ref: 'EscalationPolicy' },
    // how long after resolving an incident a new alert reopens it instead of opening a new one
    reopenWindowMinutes: { type: Number, default: 10, min: 0, max: 1440 },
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

module.exports = mongoose.model('Service', serviceSchema);
