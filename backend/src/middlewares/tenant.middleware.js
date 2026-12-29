const Tenant = require('../models/tenant.model');
const { ApiError } = require('../utils/apiResponse.util');
const asyncHandler = require('../utils/asyncHandler.util');
const { assertValidObjectId } = require('../utils/referenceValidator.util');

/**
 * Enforce single-tenant isolation for store users, and resolve target tenant context
 * for tenant-independent Platform Super Admins when operating on store-scoped routes.
 */
const enforceTenantContext = asyncHandler(async (req, _res, next) => {
  if (!req.user) {
    throw new ApiError(401, 'Authenticated user context is missing.');
  }

  // Tenant-independent Platform Super Admin
  if (req.user.isPlatformSuperAdmin && !req.user.tenantObjectId) {
    const requestedTenantId =
      req.headers['x-tenant-id'] ||
      (req.query && req.query.tenantId) ||
      (req.body && req.body.tenantId);

    if (requestedTenantId) {
      const targetId = assertValidObjectId(requestedTenantId, 'Tenant ID');
      const targetTenant = await Tenant.findById(targetId).select('_id status').lean();
      if (!targetTenant) {
        throw new ApiError(404, 'Requested tenant not found.');
      }
      req.tenantId = targetTenant._id;
    } else {
      const activeTenant = await Tenant.findOne({ status: 'active' }).sort({ createdAt: 1 }).select('_id').lean();
      req.tenantId = activeTenant ? activeTenant._id : null;
    }

    if (req.body && typeof req.body === 'object' && 'tenantId' in req.body) {
      delete req.body.tenantId;
    }
    return next();
  }

  // Strict single-tenant isolation for store users
  if (!req.user.tenantObjectId) {
    throw new ApiError(401, 'Authenticated tenant context is missing.');
  }

  const activeTenantId = String(req.user.tenantObjectId);

  const suppliedValues = [
    req.body && req.body.tenantId,
    req.query && req.query.tenantId
  ].filter((val) => val !== undefined && val !== null && val !== '');

  for (const supplied of suppliedValues) {
    if (String(supplied) !== activeTenantId) {
      throw new ApiError(403, 'Cross-tenant access or tenantId override is forbidden.');
    }
  }

  if (req.body && typeof req.body === 'object' && 'tenantId' in req.body) {
    delete req.body.tenantId;
  }

  req.tenantId = req.user.tenantObjectId;
  return next();
});

module.exports = enforceTenantContext;
