const User = require('../models/user.model');
const Role = require('../models/role.model');
const Staff = require('../models/staff.model');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

async function listUsers(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenantId };
  if (query.status) {
    filter.status = query.status;
  }
  if (query.roleId) {
    filter.roleId = query.roleId;
  }

  const [items, total] = await Promise.all([
    User.find(filter)
      .populate('roleId', 'name isActive')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter)
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
}

async function getUserById(tenantId, userId) {
  const user = await findTenantRecord(User, userId, tenantId, { label: 'User' });
  await user.populate('roleId', 'name description isActive');
  return user;
}

async function createUser(tenantId, data) {
  const role = await findTenantRecord(Role, data.roleId, tenantId, { label: 'Role' });
  if (!role.isActive) {
    throw new ApiError(400, 'Cannot assign an inactive role to a user.');
  }
  if (role.name === 'Owner') {
    throw new ApiError(403, 'Store Owner role cannot be assigned to staff accounts.');
  }

  const user = await User.create({
    tenantId,
    roleId: role._id,
    email: data.email,
    password: data.password,
    status: data.status || 'active'
  });

  await user.populate('roleId', 'name isActive');
  return user;
}

async function updateUser(tenantId, userId, data, actingUserId = null) {
  const user = await findTenantRecord(User, userId, tenantId, { label: 'User' });
  const currentRole = await Role.findById(user.roleId).select('name').lean();
  const isTargetOwner = currentRole?.name === 'Owner';
  const isSelf = actingUserId && String(user._id) === String(actingUserId);

  if (isTargetOwner && !isSelf) {
    throw new ApiError(403, 'Tenant Admin account is immutable and can only be modified by the Tenant Admin himself.');
  }

  if (data.email !== undefined && String(data.email).trim().toLowerCase() !== user.email) {
    if (isTargetOwner) {
      throw new ApiError(403, 'Tenant subscription email is read-only and cannot be changed.');
    }
    user.email = data.email;
  }

  if (data.roleId !== undefined) {
    const role = await findTenantRecord(Role, data.roleId, tenantId, { label: 'Role' });
    if (!role.isActive) {
      throw new ApiError(400, 'Cannot assign an inactive role to a user.');
    }
    if (isTargetOwner && String(role._id) !== String(user.roleId)) {
      throw new ApiError(403, 'Tenant Admin role cannot be changed.');
    }
    if (!isTargetOwner && role.name === 'Owner') {
      throw new ApiError(403, 'Store Owner role cannot be assigned to staff accounts.');
    }
    user.roleId = role._id;
  }

  if (data.password !== undefined) {
    user.password = data.password;
  }
  if (data.status !== undefined) {
    if (isTargetOwner && data.status !== 'active') {
      throw new ApiError(403, 'Tenant Admin account cannot be deactivated from store workspace.');
    }
    user.status = data.status;
  }

  await user.save();
  await user.populate('roleId', 'name isActive');
  return user;
}

async function deleteUser(tenantId, userId, actingUserId) {
  const user = await findTenantRecord(User, userId, tenantId, { label: 'User' });
  const currentRole = await Role.findById(user.roleId).select('name').lean();
  if (currentRole?.name === 'Owner') {
    throw new ApiError(403, 'Tenant Admin account cannot be deleted.');
  }
  if (actingUserId && String(user._id) === String(actingUserId)) {
    throw new ApiError(400, 'Cannot delete your own active user account.');
  }

  await Staff.updateMany({ tenantId, userId: user._id }, { $set: { userId: null } });
  await user.deleteOne();
  return { id: user._id };
}

module.exports = {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser
};
