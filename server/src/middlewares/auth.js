const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const env = require('../config/env');

/** Require a valid "Authorization: Bearer <jwt>" header; puts the user on req.user. */
async function auth(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new AppError(401, 'UNAUTHENTICATED', 'Login required');

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new AppError(401, 'UNAUTHENTICATED', 'Session expired or invalid, please log in again');
  }

  const user = await User.findById(payload.sub);
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'User no longer exists');
  req.user = user;
  next();
}

/** Allow only the given roles. Use after auth. */
const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.user.role))
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission');
    next();
  };

module.exports = { auth, requireRole };
