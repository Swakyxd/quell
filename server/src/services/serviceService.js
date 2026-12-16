const crypto = require('crypto');
const Service = require('../models/Service');
const ApiKey = require('../models/ApiKey');
const Shift = require('../models/Shift');
const EscalationPolicy = require('../models/EscalationPolicy');
const AppError = require('../utils/AppError');

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

async function assertPolicyExists(policyId) {
  if (policyId && !(await EscalationPolicy.exists({ _id: policyId }))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Escalation policy does not exist');
  }
}

/** @returns {Promise<object>} the service, or throws 404 */
async function get(id) {
  const service = await Service.findById(id).populate('escalationPolicy', 'name');
  if (!service) throw new AppError(404, 'NOT_FOUND', 'Service not found');
  return service;
}

const list = () => Service.find().sort('name').populate('escalationPolicy', 'name');

async function create(data) {
  await assertPolicyExists(data.escalationPolicy);
  return Service.create(data);
}

async function update(id, data) {
  await assertPolicyExists(data.escalationPolicy);
  const service = await Service.findByIdAndUpdate(id, data, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!service) throw new AppError(404, 'NOT_FOUND', 'Service not found');
  return service;
}

/** Delete a service with its keys and shifts. */
// ponytail: incidents keep a dangling service ref; block delete when incidents exist if that matters.
async function remove(id) {
  const service = await Service.findByIdAndDelete(id);
  if (!service) throw new AppError(404, 'NOT_FOUND', 'Service not found');
  await Promise.all([ApiKey.deleteMany({ service: id }), Shift.deleteMany({ service: id })]);
}

/**
 * Create an API key for a service. The full key is returned only here; only its SHA-256 hash is
 * stored, so a database leak does not leak usable keys.
 */
async function createApiKey(serviceId, { name }) {
  await get(serviceId);
  const key = `qk_${crypto.randomBytes(24).toString('base64url')}`;
  const apiKey = await ApiKey.create({
    name,
    prefix: key.slice(0, 8),
    keyHash: hashKey(key),
    service: serviceId,
  });
  return { apiKey, key };
}

const listApiKeys = (serviceId) => ApiKey.find({ service: serviceId }).sort('-createdAt');

async function revokeApiKey(id) {
  const apiKey = await ApiKey.findOneAndUpdate(
    { _id: id, revokedAt: null },
    { revokedAt: new Date() },
    { returnDocument: 'after' },
  );
  if (!apiKey) throw new AppError(404, 'NOT_FOUND', 'API key not found or already revoked');
}

module.exports = {
  hashKey,
  get,
  list,
  create,
  update,
  remove,
  createApiKey,
  listApiKeys,
  revokeApiKey,
};
