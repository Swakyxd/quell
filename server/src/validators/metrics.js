const { z } = require('zod');

// Defaults to the last 7 days.
const summaryQuery = z
  .object({
    from: z.coerce.date().default(() => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
    to: z.coerce.date().default(() => new Date()),
  })
  .refine((q) => q.from < q.to, { message: 'from must be before to', path: ['from'] });

const validTimeZone = (tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const dailyQuery = z
  .object({
    from: z.coerce.date().default(() => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
    to: z.coerce.date().default(() => new Date()),
    tz: z.string().max(64).default('UTC').refine(validTimeZone, 'Unknown time zone'),
  })
  .refine((q) => q.from < q.to, { message: 'from must be before to', path: ['from'] })
  .refine((q) => q.to - q.from <= 92 * 24 * 60 * 60 * 1000, {
    message: 'Range can be at most 92 days',
    path: ['from'],
  });

module.exports = { summaryQuery, dailyQuery };
