const env = require('../config/environment.config');
const { ApiError, sendError } = require('../utils/apiResponse.util');

/**
 * Centralized Express error handler.
 * Normalizes Mongoose, JWT, and operational errors into consistent JSON responses.
 */
function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error.';
  let errors = err.errors || null;

  // Mongoose schema validation error
  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    message = 'Database validation failed.';
    errors = Object.values(err.errors).map((valErr) => ({
      field: valErr.path,
      message: valErr.message
    }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'identifier'} value.`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const duplicateFields = err.keyValue ? Object.keys(err.keyValue) : [];
    message = duplicateFields.length > 0
      ? `Duplicate value for unique field(s): ${duplicateFields.join(', ')}.`
      : 'Duplicate record violates unique constraint.';
    errors = duplicateFields.map((field) => ({
      field,
      message: `Duplicate value for ${field}.`
    }));
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired.';
  } else if (!(err instanceof ApiError) && statusCode >= 500) {
    if (!env.isTest) {
      console.error('Unhandled server error:', err.message);
    }
    if (env.isProduction) {
      message = 'Internal server error.';
    }
  }

  return sendError(res, { statusCode, message, errors });
}

module.exports = errorHandler;
