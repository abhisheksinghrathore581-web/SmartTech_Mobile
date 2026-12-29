/**
 * Custom operational HTTP error with status code and optional validation/field details.
 */
class ApiError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message
   * @param {Array<object>|object|null} [errors]
   */
  constructor(statusCode, message, errors = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Send a standardized JSON success response.
 * @param {import('express').Response} res
 * @param {object} [options]
 * @param {number} [options.statusCode=200]
 * @param {string} [options.message='Success']
 * @param {*} [options.data=null]
 * @param {object|null} [options.meta=null]
 */
function sendSuccess(res, { statusCode = 200, message = 'Success', data = null, meta = null } = {}) {
  const payload = {
    success: true,
    message,
    data
  };

  if (meta !== null && meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

/**
 * Send a standardized HTTP 201 Created response.
 */
function sendCreated(res, message = 'Created successfully', data = null) {
  return sendSuccess(res, { statusCode: 201, message, data });
}

/**
 * Send a standardized JSON error response.
 */
function sendError(res, { statusCode = 500, message = 'Internal server error', errors = null } = {}) {
  const payload = {
    success: false,
    message
  };

  if (errors !== null && errors !== undefined) {
    payload.errors = errors;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  ApiError,
  sendSuccess,
  sendCreated,
  sendError
};
