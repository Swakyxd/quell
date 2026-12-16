const AppError = require('../utils/AppError');

/**
 * Validate req[where] against a Zod schema and replace it with the parsed (typed, trimmed) value.
 * Express 5 makes req.query a getter, so we redefine the property instead of assigning it.
 */
const validate =
  (schema, where = 'body') =>
  (req, _res, next) => {
    const result = schema.safeParse(req[where] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request', details));
    }
    Object.defineProperty(req, where, { value: result.data, writable: true, enumerable: true });
    next();
  };

module.exports = validate;
