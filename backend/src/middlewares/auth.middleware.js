const User = require('../models/user.model');
const Tenant = require('../models/tenant.model');
const Role = require('../models/role.model');
const RolePermission = require('../models/rolePermission.model');
const { verifyAccessToken } = require('../utils/generateToken.util');
const { ApiError } = require('../utils/apiResponse.util');
const asyncHandler = require('../utils/asyncHandler.util');

/**
 * Verify JWT bearer token, validate user/role/tenant status, and attach RBAC context to req.user.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required. Bearer token is missing.');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new ApiError(401, 'Authentication token is empty.');
  }

  const decoded = verifyAccessToken(token);
  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new ApiError(401, 'Authenticated user account no longer exists.');
  }

  if (user.status !== 'active') {
    throw new ApiError(403, `User account is ${user.status}. Access denied.`);
  }

  const [tenant, role] = await Promise.all([
    Tenant.findById(user.tenantId),
    Role.findOne({ _id: user.roleId, tenantId: user.tenantId })
  ]);

  if (!tenant || tenant.status !== 'active') {
    throw new ApiError(403, 'Tenant account is inactive or unavailable.');
  }

  if (!role || !role.isActive) {
    throw new ApiError(403, 'Assigned user role is inactive or unavailable.');
  }

  const rolePermissions = await RolePermission.find({ roleId: role._id })
    .populate('permissionId', 'module action')
    .lean();

  const permissionSet = new Set();
  for (const rp of rolePermissions) {
    if (rp.permissionId && rp.permissionId.module && rp.permissionId.action) {
      permissionSet.add(`${rp.permissionId.module}:${rp.permissionId.action}`);
    }
  }

  req.user = {
    id: user._id.toString(),
    _id: user._id,
    tenantId: user.tenantId.toString(),
    tenantObjectId: user.tenantId,
    roleId: role._id.toString(),
    roleName: role.name,
    email: user.email,
    status: user.status,
    permissions: permissionSet
  };

  req.tenantId = user.tenantId;
  next();
});

module.exports = authenticate;
