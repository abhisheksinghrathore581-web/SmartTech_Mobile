const { ApiError } = require('../utils/apiResponse.util');

/**
 * Forward unmatched API routes to the centralized error handler.
 */
function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

module.exports = notFoundHandler;
