const { rateLimit } = require('express-rate-limit');
const AppError = require('../utils/AppError');

/** Per-API-key limit on alert ingestion, so one noisy sender can't flood the database. */
const alertRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  keyGenerator: (req) => req.get('x-api-key') || 'anonymous',
  handler: (_req, _res, next) =>
    next(new AppError(429, 'RATE_LIMITED', 'Too many alerts, slow down')),
});

module.exports = { alertRateLimit };
