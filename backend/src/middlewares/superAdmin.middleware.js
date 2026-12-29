const { ApiError } = require('../utils/apiResponse.util');

/**
 * Restrict access strictly to tenant-independent Platform Super Admin accounts.
 */
function requirePlatformSuperAdmin(req, _res, next) {
  if (!req.user) {
    return next(new ApiError(401, 'Authentication required.'));
  }

  if (!req.user.isPlatformSuperAdmin || req.user.roleName !== 'Super Admin' || req.user.tenantObjectId !== null) {
    return next(new ApiError(403, 'Access denied. Platform Super Admin privileges required.'));
  }

  return next();
}

module.exports = requirePlatformSuperAdmin;
