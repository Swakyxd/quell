const { z } = require('zod');
const { objectId } = require('./shared');

const create = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  description: z.string().trim().max(500).optional(),
  escalationPolicy: objectId.optional(),
  reopenWindowMinutes: z.number().int().min(0).max(1440).optional(),
});

const update = create.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');

const apiKey = z.object({ name: z.string().trim().min(1, 'Name is required').max(80) });

module.exports = { create, update, apiKey };
