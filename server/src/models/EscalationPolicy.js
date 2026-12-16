const mongoose = require('mongoose');

// A step's order is its position in the array, so no separate `order` field to keep in sync.
const stepSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    waitMinutes: { type: Number, required: true, min: 1, max: 1440 },
  },
  { _id: false },
);

const escalationPolicySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    steps: {
      type: [stepSchema],
      validate: {
        validator: (steps) => steps.length > 0,
        message: 'An escalation policy needs at least one step.',
      },
    },
    // how many times to run through the steps again if nobody acknowledges
    repeatCount: { type: Number, default: 0, min: 0, max: 5 },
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

module.exports = mongoose.model('EscalationPolicy', escalationPolicySchema);
