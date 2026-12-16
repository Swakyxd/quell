const mongoose = require('mongoose');

const apiKeySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // first 8 chars of the key, safe to show so a user can tell their keys apart
    prefix: { type: String, required: true },
    // SHA-256 hex of the full key; the full key itself is never stored
    keyHash: { type: String, required: true, unique: true, select: false },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true, index: true },
    lastUsedAt: { type: Date },
    // null = active
    revokedAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.keyHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

module.exports = mongoose.model('ApiKey', apiKeySchema);
