const { z } = require('zod');
const { objectId } = require('./shared');

const policy = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  steps: z
    .array(z.object({ user: objectId, waitMinutes: z.number().int().min(1).max(1440) }))
    .min(1, 'At least one step is required')
    .max(10),
  repeatCount: z.number().int().min(0).max(5).optional(),
});

module.exports = { policy };
