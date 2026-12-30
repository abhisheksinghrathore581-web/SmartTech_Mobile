const Role = require('../models/role.model');
const Permission = require('../models/permission.model');
const RolePermission = require('../models/rolePermission.model');
const User = require('../models/user.model');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord, assertValidObjectId } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

async function listRoles(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: 'name' });
  const filter = { tenantId };
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true' || query.isActive === true;
  }

  const [items, total] = await Promise.all([
    Role.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Role.countDocuments(filter)
  ]);

  const roleIds = items.map((r) => r._id);
  const rolePermissions = roleIds.length > 0
    ? await RolePermission.find({ roleId: { $in: roleIds } })
        .populate('permissionId', 'module action description')
        .lean()
    : [];

  const permsByRoleId = new Map();
  for (const rp of rolePermissions) {
    if (!rp.permissionId) continue;
    const key = String(rp.roleId);
    if (!permsByRoleId.has(key)) permsByRoleId.set(key, []);
    permsByRoleId.get(key).push(rp.permissionId);
  }

  const enrichedItems = items.map((role) => {
    const perms = permsByRoleId.get(String(role._id)) || [];
    return {
      ...role,
      permissions: perms,
      permissionIds: perms.map((p) => String(p._id))
    };
  });

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getRoleWithPermissions(tenantId, roleId) {
  const role = await findTenantRecord(Role, roleId, tenantId, { label: 'Role' });
  const rolePermissions = await RolePermission.find({ roleId: role._id })
    .populate('permissionId', 'module action description')
    .lean();

  return {
    ...role.toObject(),
    permissions: rolePermissions
      .filter((rp) => rp.permissionId)
      .map((rp) => rp.permissionId)
  };
}

async function createRole(tenantId, data) {
  const trimmedName = String(data.name || '').trim();
  if (['owner', 'super admin'].includes(trimmedName.toLowerCase())) {
    throw new ApiError(400, `Role name "${trimmedName}" is reserved.`);
  }

  const role = await Role.create({
    tenantId,
    name: trimmedName,
    description: data.description || '',
    isActive: data.isActive !== undefined ? data.isActive : true
  });

  if (Array.isArray(data.permissionIds) && data.permissionIds.length > 0) {
    await assignPermissionsToRole(tenantId, role._id, data.permissionIds);
  }

  return getRoleWithPermissions(tenantId, role._id);
}

async function updateRole(tenantId, roleId, data) {
  const role = await findTenantRecord(Role, roleId, tenantId, { label: 'Role' });
  if (role.name === 'Owner') {
    throw new ApiError(403, 'Store Owner role and its entitlements are managed by the Platform Super Admin.');
  }

  if (data.name !== undefined) {
    const trimmedName = String(data.name || '').trim();
    if (['owner', 'super admin'].includes(trimmedName.toLowerCase())) {
      throw new ApiError(400, `Role name "${trimmedName}" is reserved.`);
    }
    role.name = trimmedName;
  }
  if (data.description !== undefined) role.description = data.description;
  if (data.isActive !== undefined) role.isActive = data.isActive;

  await role.save();

  if (Array.isArray(data.permissionIds)) {
    await assignPermissionsToRole(tenantId, role._id, data.permissionIds);
  }

  return getRoleWithPermissions(tenantId, role._id);
}

async function deleteRole(tenantId, roleId) {
  const role = await findTenantRecord(Role, roleId, tenantId, { label: 'Role' });
  if (role.name === 'Owner') {
    throw new ApiError(403, 'Store Owner role cannot be deleted.');
  }
  const assignedUsers = await User.countDocuments({ tenantId, roleId: role._id });
  if (assignedUsers > 0) {
    throw new ApiError(409, 'Cannot delete role assigned to existing users.');
  }

  await RolePermission.deleteMany({ roleId: role._id });
  await role.deleteOne();
  return { id: role._id };
}

async function assignPermissionsToRole(tenantId, roleId, permissionIds) {
  const role = await findTenantRecord(Role, roleId, tenantId, { label: 'Role' });
  if (role.name === 'Owner') {
    throw new ApiError(403, 'Store Owner module entitlements are managed by the Platform Super Admin.');
  }

  const uniqueIds = [...new Set(permissionIds.map((id) => String(assertValidObjectId(id, 'Permission ID'))))];

  const foundPermissions = await Permission.find({ _id: { $in: uniqueIds } }).select('_id').lean();
  if (foundPermissions.length !== uniqueIds.length) {
    throw new ApiError(400, 'One or more permission IDs are invalid.');
  }

  const ownerRole = await Role.findOne({ tenantId, name: 'Owner' }).select('_id').lean();
  if (ownerRole) {
    const ownerPerms = await RolePermission.find({ roleId: ownerRole._id }).select('permissionId').lean();
    const allowedSet = new Set(ownerPerms.map((rp) => String(rp.permissionId)));
    const hasDisabledModulePerm = uniqueIds.some((id) => !allowedSet.has(id));
    if (hasDisabledModulePerm) {
      throw new ApiError(403, 'Cannot assign permissions for modules disabled for this tenant.');
    }
  }

  await RolePermission.deleteMany({ roleId: role._id });
  if (uniqueIds.length > 0) {
    await RolePermission.insertMany(
      uniqueIds.map((permissionId) => ({
        roleId: role._id,
        permissionId
      }))
    );
  }

  return getRoleWithPermissions(tenantId, role._id);
}

module.exports = {
  listRoles,
  getRoleWithPermissions,
  createRole,
  updateRole,
  deleteRole,
  assignPermissionsToRole
};
