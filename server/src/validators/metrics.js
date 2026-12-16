const { z } = require('zod');

// Defaults to the last 7 days.
const summaryQuery = z
  .object({
    from: z.coerce.date().default(() => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
    to: z.coerce.date().default(() => new Date()),
  })
  .refine((q) => q.from < q.to, { message: 'from must be before to', path: ['from'] });

module.exports = { summaryQuery };
