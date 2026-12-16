const Shift = require('../models/Shift');
const Service = require('../models/Service');
const User = require('../models/User');
const AppError = require('../utils/AppError');

async function assertService(serviceId) {
  const service = await Service.findById(serviceId).populate('escalationPolicy');
  if (!service) throw new AppError(404, 'NOT_FOUND', 'Service not found');
  return service;
}

const listShifts = async (serviceId) => {
  await assertService(serviceId);
  return Shift.find({ service: serviceId }).sort('startsAt').populate('user', 'name email');
};

/** Add a shift, rejecting any overlap with another shift on the same service. */
// ponytail: check-then-insert can race with a concurrent admin; fine for a handful of admins.
async function createShift(serviceId, { user, startsAt, endsAt }) {
  await assertService(serviceId);
  if (!(await User.exists({ _id: user })))
    throw new AppError(400, 'VALIDATION_ERROR', 'User does not exist');

  // Two ranges overlap when each starts before the other ends. Touching ends (09:00-17:00, 17:00-01:00) is fine.
  const clash = await Shift.findOne({
    service: serviceId,
    startsAt: { $lt: endsAt },
    endsAt: { $gt: startsAt },
  });
  if (clash)
    throw new AppError(409, 'SHIFT_OVERLAP', 'Shift overlaps an existing shift for this service');

  return Shift.create({ service: serviceId, user, startsAt, endsAt });
}

async function deleteShift(serviceId, shiftId) {
  const shift = await Shift.findOneAndDelete({ _id: shiftId, service: serviceId });
  if (!shift) throw new AppError(404, 'NOT_FOUND', 'Shift not found');
}

/**
 * Who is on call for a service at a moment: the active shift's user, else the escalation
 * policy's first-step user, else nobody.
 * @returns {Promise<{ user: object|null, source: 'shift'|'policy'|'none' }>}
 */
async function currentFor(serviceId, at = new Date()) {
  const service = await assertService(serviceId);
  const shift = await Shift.findOne({
    service: serviceId,
    startsAt: { $lte: at },
    endsAt: { $gt: at },
  }).populate('user', 'name email');
  if (shift?.user) return { user: shift.user, source: 'shift' };

  const firstUserId = service.escalationPolicy?.steps[0]?.user;
  const user = firstUserId && (await User.findById(firstUserId, 'name email'));
  if (user) return { user, source: 'policy' };

  return { user: null, source: 'none' };
}

module.exports = { listShifts, createShift, deleteShift, currentFor };
