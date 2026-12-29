/**
 * Wrap an async Express handler so rejected promises pass directly to error middleware.
 * @param {Function} fn
 * @returns {import('express').RequestHandler}
 */
function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
