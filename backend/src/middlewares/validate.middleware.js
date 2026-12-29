const { validationResult } = require('express-validator');
const { sendError } = require('../utils/apiResponse.util');

/**
 * Collect express-validator errors and return standardized HTTP 400 response.
 */
function validateRequest(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const errors = result.array({ onlyFirstError: false }).map((err) => ({
    field: err.path || err.param || 'unknown',
    location: err.location || 'body',
    message: err.msg
  }));

  return sendError(res, {
    statusCode: 400,
    message: 'Validation failed.',
    errors
  });
}

module.exports = validateRequest;
