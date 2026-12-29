const User = require('../models/user.model');
const Tenant = require('../models/tenant.model');
const Role = require('../models/role.model');
const RolePermission = require('../models/rolePermission.model');
const { generateAccessToken } = require('../utils/generateToken.util');
const { ApiError } = require('../utils/apiResponse.util');
const { recordAuditLog } = require('./auditLog.service');

/**
 * Authenticate a user by email and password and issue a JWT token.
 */
async function login({ email, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (user.status !== 'active') {
    throw new ApiError(403, `User account is ${user.status}.`);
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const [tenant, role] = await Promise.all([
    Tenant.findById(user.tenantId),
    Role.findOne({ _id: user.roleId, tenantId: user.tenantId })
  ]);

  if (!tenant || tenant.status !== 'active') {
    throw new ApiError(403, 'Tenant account is inactive.');
  }

  if (!role || !role.isActive) {
    throw new ApiError(403, 'Assigned role is inactive.');
  }

  user.lastLogin = new Date();
  await user.save();

  const rolePermissions = await RolePermission.find({ roleId: role._id })
    .populate('permissionId', 'module action description')
    .lean();

  const permissions = rolePermissions
    .filter((rp) => rp.permissionId)
    .map((rp) => `${rp.permissionId.module}:${rp.permissionId.action}`);

  const token = generateAccessToken({
    userId: user._id,
    tenantId: user.tenantId,
    roleId: role._id
  });

  await recordAuditLog({
    tenantId: user.tenantId,
    userId: user._id,
    action: 'LOGIN',
    module: 'auth',
    description: `User ${user.email} logged in`
  });

  return {
    token,
    user: {
      id: user._id,
      email: user.email,
      status: user.status,
      lastLogin: user.lastLogin,
      tenantId: user.tenantId,
      role: {
        id: role._id,
        name: role.name
      },
      permissions
    }
  };
}

/**
 * Retrieve authenticated user context with tenant, role, and permissions.
 */
async function getCurrentUserContext(userId) {
  const user = await User.findById(userId)
    .populate('tenantId', 'businessName ownerName email status')
    .populate('roleId', 'name description isActive');

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const rolePermissions = await RolePermission.find({ roleId: user.roleId._id })
    .populate('permissionId', 'module action description')
    .lean();

  const permissions = rolePermissions
    .filter((rp) => rp.permissionId)
    .map((rp) => `${rp.permissionId.module}:${rp.permissionId.action}`);

  return {
    id: user._id,
    email: user.email,
    status: user.status,
    lastLogin: user.lastLogin,
    tenant: user.tenantId,
    role: user.roleId,
    permissions
  };
}

module.exports = {
  login,
  getCurrentUserContext
};
