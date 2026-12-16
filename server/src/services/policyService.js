const EscalationPolicy = require('../models/EscalationPolicy');
const User = require('../models/User');
const AppError = require('../utils/AppError');

async function assertUsersExist(steps) {
  const ids = [...new Set(steps.map((s) => s.user))];
  if ((await User.countDocuments({ _id: { $in: ids } })) !== ids.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Every step must reference an existing user');
  }
}

const list = () => EscalationPolicy.find().sort('name').populate('steps.user', 'name email');

async function create(data) {
  await assertUsersExist(data.steps);
  return EscalationPolicy.create(data);
}

/** Replace a policy (PUT): steps are always sent as a whole list. */
async function replace(id, data) {
  await assertUsersExist(data.steps);
  const policy = await EscalationPolicy.findByIdAndUpdate(
    id,
    { repeatCount: 0, ...data },
    { returnDocument: 'after', runValidators: true },
  );
  if (!policy) throw new AppError(404, 'NOT_FOUND', 'Escalation policy not found');
  return policy;
}

module.exports = { list, create, replace };
