const { z } = require('zod');
const { SEVERITIES } = require('../models/Incident');

const alert = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  severity: z.enum(SEVERITIES),
  source: z.string().trim().max(100).optional(),
  dedupKey: z.string().trim().min(1).max(200).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

module.exports = { alert };
