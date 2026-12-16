const ApiKey = require('../models/ApiKey');
const AppError = require('../utils/AppError');
const { hashKey } = require('../services/serviceService');

/** Authenticate a machine sender by its x-api-key header; sets req.serviceId. */
async function apiKeyAuth(req, _res, next) {
  const key = req.get('x-api-key');
  const apiKey =
    key &&
    (await ApiKey.findOneAndUpdate(
      { keyHash: hashKey(key), revokedAt: null },
      { lastUsedAt: new Date() },
    ));
  if (!apiKey) throw new AppError(401, 'INVALID_API_KEY', 'Missing, invalid or revoked API key');
  req.serviceId = apiKey.service;
  next();
}

module.exports = apiKeyAuth;
