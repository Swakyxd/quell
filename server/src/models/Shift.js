const mongoose = require('mongoose');

const shiftSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startsAt: { type: Date, required: true },
    endsAt: {
      type: Date,
      required: true,
      validate: {
        // `this` is the document only on create/save. In findOneAndUpdate it is the Query, so
        // this.startsAt is undefined and every update would be rejected. Shifts are therefore
        // immutable: the API changes a shift by deleting it and creating a new one.
        validator: function (value) {
          return value > this.startsAt;
        },
        message: 'endsAt must be after startsAt.',
      },
    },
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

// who is on call for a service at a given time
shiftSchema.index({ service: 1, startsAt: 1 });

module.exports = mongoose.model('Shift', shiftSchema);
