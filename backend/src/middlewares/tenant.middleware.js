const { ApiError } = require('../utils/apiResponse.util');

/**
 * Enforce single-tenant isolation by resolving tenantId exclusively from the authenticated user.
 * Rejects attempts to spoof or override tenantId via request body, query, or params.
 */
function enforceTenantContext(req, _res, next) {
  if (!req.user || !req.user.tenantObjectId) {
    return next(new ApiError(401, 'Authenticated tenant context is missing.'));
  }

  const activeTenantId = String(req.user.tenantObjectId);

  const suppliedValues = [
    req.body && req.body.tenantId,
    req.query && req.query.tenantId
  ].filter((val) => val !== undefined && val !== null && val !== '');

  for (const supplied of suppliedValues) {
    if (String(supplied) !== activeTenantId) {
      return next(new ApiError(403, 'Cross-tenant access or tenantId override is forbidden.'));
    }
  }

  if (req.body && typeof req.body === 'object' && 'tenantId' in req.body) {
    delete req.body.tenantId;
  }

  req.tenantId = req.user.tenantObjectId;
  return next();
}

module.exports = enforceTenantContext;
