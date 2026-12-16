const mongoose = require('mongoose');

const ROLES = ['admin', 'responder'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select: false = never loaded unless a query asks for it explicitly
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'responder' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;
