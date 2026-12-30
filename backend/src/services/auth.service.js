const User = require('../models/user.model');
const Staff = require('../models/staff.model');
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

  const role = await Role.findById(user.roleId);
  if (!role || !role.isActive) {
    throw new ApiError(403, 'Assigned role is inactive.');
  }

  let isPlatformSuperAdmin = false;
  let staff = null;
  let tenantRecord = null;
  if (user.tenantId) {
    if (!role.tenantId || String(role.tenantId) !== String(user.tenantId)) {
      throw new ApiError(403, 'Assigned role does not belong to the user tenant.');
    }
    const [tenant, linkedStaff] = await Promise.all([
      Tenant.findById(user.tenantId).lean(),
      Staff.findOne({ tenantId: user.tenantId, userId: user._id }).lean()
    ]);
    if (!tenant || tenant.status !== 'active') {
      throw new ApiError(403, 'Tenant account is inactive.');
    }
    tenantRecord = {
      _id: tenant._id,
      businessName: tenant.businessName,
      ownerName: tenant.ownerName,
      email: tenant.email,
      state: tenant.state,
      status: tenant.status
    };
    staff = linkedStaff;
  } else {
    if (role.name !== 'Super Admin' || role.tenantId !== null) {
      throw new ApiError(403, 'User is missing a valid tenant assignment.');
    }
    isPlatformSuperAdmin = true;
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
    tenantId: user.tenantId || null,
    roleId: role._id
  });

  await recordAuditLog({
    tenantId: user.tenantId || null,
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
      name: staff?.name || (isPlatformSuperAdmin ? 'Platform Super Admin' : user.email.split('@')[0]),
      phone: staff?.phone || '',
      designation: staff?.designation || role.name,
      status: user.status,
      lastLogin: user.lastLogin,
      tenantId: user.tenantId || null,
      tenant: tenantRecord,
      isPlatformSuperAdmin,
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
    .populate('tenantId', 'businessName ownerName email state status')
    .populate('roleId', 'name description isActive');

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const isPlatformSuperAdmin = !user.tenantId && user.roleId?.name === 'Super Admin';

  const [rolePermissions, staff] = await Promise.all([
    RolePermission.find({ roleId: user.roleId._id })
      .populate('permissionId', 'module action description')
      .lean(),
    user.tenantId
      ? Staff.findOne({ tenantId: user.tenantId._id || user.tenantId, userId: user._id }).lean()
      : Promise.resolve(null)
  ]);

  const permissions = rolePermissions
    .filter((rp) => rp.permissionId)
    .map((rp) => `${rp.permissionId.module}:${rp.permissionId.action}`);

  return {
    id: user._id,
    email: user.email,
    name: staff?.name || (isPlatformSuperAdmin ? 'Platform Super Admin' : user.email.split('@')[0]),
    phone: staff?.phone || '',
    designation: staff?.designation || user.roleId?.name || '',
    status: user.status,
    lastLogin: user.lastLogin,
    tenant: user.tenantId || null,
    isPlatformSuperAdmin,
    role: user.roleId,
    staff: staff || null,
    permissions
  };
}

/**
 * Allow an authenticated user to update their own profile (email, linked staff name/phone, password).
 */
async function updateOwnProfile(userId, _tenantId, payload = {}) {
  const user = await User.findById(userId).select('+password');
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const role = await Role.findById(user.roleId).lean();

  if (payload.email !== undefined) {
    const normalizedEmail = String(payload.email).trim().toLowerCase();
    if (normalizedEmail !== user.email) {
      if (user.tenantId && role?.name === 'Owner') {
        throw new ApiError(403, 'Tenant subscription email is read-only and cannot be changed.');
      }
      const existingEmail = await User.findOne({ email: normalizedEmail, _id: { $ne: user._id } }).lean();
      if (existingEmail) {
        throw new ApiError(409, 'Email address is already in use by another account.');
      }
      user.email = normalizedEmail;
    }
  }

  if (payload.newPassword) {
    if (!payload.currentPassword) {
      throw new ApiError(400, 'Current password is required to set a new password.');
    }
    const matches = await user.comparePassword(payload.currentPassword);
    if (!matches) {
      throw new ApiError(400, 'Current password is incorrect.');
    }
    user.password = payload.newPassword;
  }

  await user.save();
  if (user.tenantId && (payload.name !== undefined || payload.phone !== undefined)) {
    let staff = await Staff.findOne({ tenantId: user.tenantId, userId: user._id });
    if (staff) {
      if (payload.name !== undefined) staff.name = payload.name;
      if (payload.phone !== undefined) staff.phone = payload.phone;
      await staff.save();
    } else if (payload.name) {
      const tenant = await Tenant.findById(user.tenantId).lean();
      staff = await Staff.create({
        tenantId: user.tenantId,
        userId: user._id,
        name: payload.name,
        phone: payload.phone || tenant?.phone || '0000000000',
        designation: role?.name || 'Staff',
        joiningDate: new Date(),
        salary: 0,
        isActive: true
      });
    }
  }

  await recordAuditLog({
    tenantId: user.tenantId || null,
    userId: user._id,
    action: 'UPDATE',
    module: 'auth',
    description: `User ${user.email} updated own profile`
  });

  return getCurrentUserContext(user._id);
}

module.exports = {
  login,
  getCurrentUserContext,
  updateOwnProfile
};
