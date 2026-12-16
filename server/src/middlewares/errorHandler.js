const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

function notFound(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

/** Turn every error into { error: { code, message, details } } with the right status. */
function errorHandler(err, _req, res, _next) {
  let e = err;
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((x) => ({ field: x.path, message: x.message }));
    e = new AppError(400, 'VALIDATION_ERROR', 'Invalid data', details);
  } else if (err instanceof mongoose.Error.CastError) {
    e = new AppError(400, 'INVALID_ID', `Invalid value for ${err.path}`);
  } else if (err.code === 11000) {
    e = new AppError(
      409,
      'DUPLICATE',
      `Duplicate value for ${Object.keys(err.keyValue || {}).join(', ')}`,
    );
  } else if (err.type === 'entity.parse.failed') {
    e = new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  } else if (err.type === 'entity.too.large') {
    e = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  if (!(e instanceof AppError)) {
    console.error(err);
    e = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
    if (process.env.NODE_ENV === 'development') e.details = err.stack;
  }

  res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.details } });
}

module.exports = { notFound, errorHandler };
