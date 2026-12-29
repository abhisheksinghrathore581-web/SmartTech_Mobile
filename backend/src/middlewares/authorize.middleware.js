const { ApiError } = require('../utils/apiResponse.util');

/**
 * Require a specific RBAC permission (module + action) from database-managed RolePermission records.
 * @param {string} moduleName
 * @param {string} actionName
 */
function authorize(moduleName, actionName) {
  const requiredPermission = `${moduleName}:${actionName}`;

  return function permissionGuard(req, _res, next) {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.'));
    }

    if (!req.user.permissions || !req.user.permissions.has(requiredPermission)) {
      return next(new ApiError(403, `Insufficient permissions. Required: ${requiredPermission}.`));
    }

    return next();
  };
}

module.exports = authorize;
