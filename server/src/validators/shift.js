const { z } = require('zod');
const { objectId } = require('./shared');

const create = z
  .object({ user: objectId, startsAt: z.coerce.date(), endsAt: z.coerce.date() })
  .refine((s) => s.endsAt > s.startsAt, {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });

const currentQuery = z.object({ service: objectId });

module.exports = { create, currentQuery };
