const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const AppError = require('../utils/AppError');

const limited = (message) => (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', message));

/**
 * Alert ingestion is limited twice (Code0 security review, finding 4):
 * 1. by client IP, BEFORE the key is checked, so a flood of made-up keys can't each get a fresh
 *    bucket and hammer the database with lookups;
 * 2. by service, AFTER the key is verified, so one noisy integration can't drown out the others.
 */
const alertIpLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 1200,
  handler: limited('Too many requests from this address'),
});

const alertServiceLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  keyGenerator: (req) => String(req.serviceId),
  handler: limited('Too many alerts for this service, slow down'),
});

/**
 * Login/register: 10 failed attempts per IP + email per 15 minutes (finding 3). Successful
 * requests don't count, so a user who gets it right isn't locked out by earlier typos.
 */
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '').toLowerCase()}`,
  handler: limited('Too many attempts, try again in 15 minutes'),
});

module.exports = { alertIpLimit, alertServiceLimit, authLimit };
