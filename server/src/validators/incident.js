const { z } = require('zod');
const { objectId } = require('./shared');
const { SEVERITIES, STATUSES } = require('../models/Incident');

const listQuery = z.object({
  status: z.enum([...STATUSES, 'open']).optional(), // 'open' = triggered or acknowledged
  service: objectId.optional(),
  severity: z.enum(SEVERITIES).optional(),
  assignee: z.literal('me').optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const note = z.object({ message: z.string().trim().min(1, 'Note cannot be empty').max(2000) });

const text = z.string().trim().max(5000);
const postmortem = z
  .object({ rootCause: text.optional(), impact: text.optional(), actionItems: text.optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

const reassign = z.object({ userId: objectId });

module.exports = { listQuery, note, postmortem, reassign };
