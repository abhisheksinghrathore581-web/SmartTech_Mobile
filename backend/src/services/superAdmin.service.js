const Tenant = require('../models/tenant.model');
const User = require('../models/user.model');
const Product = require('../models/product.model');
const Role = require('../models/role.model');
const Permission = require('../models/permission.model');
const RolePermission = require('../models/rolePermission.model');
const { seedTenantSetting } = require('../seeds/tenantSetting.seed');
const { seedRoles } = require('../seeds/roles.seed');
const { seedPermissions } = require('../seeds/permissions.seed');
const { seedRolePermissions } = require('../seeds/rolePermissions.seed');
const { recordAuditLog } = require('./auditLog.service');
const { ApiError } = require('../utils/apiResponse.util');
const { assertValidObjectId } = require('../utils/referenceValidator.util');

async function getPlatformOverview() {
  const [
    activeTenants,
    suspendedTenants,
    inactiveTenants,
    totalProducts,
    systemUsers,
    recentTenants
  ] = await Promise.all([
    Tenant.countDocuments({ status: 'active' }),
    Tenant.countDocuments({ status: 'suspended' }),
    Tenant.countDocuments({ status: 'inactive' }),
    Product.countDocuments(),
    User.countDocuments({ tenantId: { $ne: null } }),
    Tenant.find().sort({ createdAt: -1 }).limit(5).lean()
  ]);

  return {
    metrics: {
      activeTenants,
      totalProducts,
      systemUsers,
      suspendedTenants,
      inactiveTenants
    },
    recentTenants
  };
}

async function listTenants(query = {}) {
  const filter = {};
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }
  if (query.search && String(query.search).trim()) {
    const regex = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [
      { businessName: regex },
      { gstin: regex },
      { ownerName: regex },
      { email: regex },
      { state: regex }
    ];
  }

  const tenants = await Tenant.find(filter).sort({ createdAt: -1 }).lean();
  const tenantIds = tenants.map((t) => t._id);

  const [userCounts, ownerRoles] = await Promise.all([
    User.aggregate([
      { $match: { tenantId: { $in: tenantIds } } },
      { $group: { _id: '$tenantId', count: { $sum: 1 } } }
    ]),
    Role.find({ tenantId: { $in: tenantIds }, name: 'Owner' }).select('_id tenantId').lean()
  ]);

  const countByTenant = new Map(userCounts.map((c) => [String(c._id), c.count]));
  const ownerRoleIds = ownerRoles.map((r) => r._id);
  const ownerUsers = ownerRoleIds.length > 0
    ? await User.find({ tenantId: { $in: tenantIds }, roleId: { $in: ownerRoleIds } })
        .select('tenantId email')
        .lean()
    : [];
  const adminEmailByTenant = new Map(ownerUsers.map((u) => [String(u.tenantId), u.email]));

  return tenants.map((t) => ({
    ...t,
    userCount: countByTenant.get(String(t._id)) || 0,
    adminEmail: adminEmailByTenant.get(String(t._id)) || t.email
  }));
}

async function createTenantWithBootstrap(actingUserId, data) {
  const tenant = await Tenant.create({
    businessName: data.businessName,
    ownerName: data.ownerName,
    email: data.email,
    phone: data.phone,
    gstin: data.gstin || '',
    address: data.address || '',
    state: data.state || '',
    status: data.status || 'active'
  });

  await seedTenantSetting(tenant._id);
  const [roleMap, permissionMap] = await Promise.all([
    seedRoles(tenant._id),
    seedPermissions()
  ]);
  await seedRolePermissions(roleMap, permissionMap);

  if (data.adminEmail && data.adminPassword) {
    const ownerRole = roleMap.get('Owner');
    if (ownerRole) {
      await User.create({
        tenantId: tenant._id,
        roleId: ownerRole._id,
        email: data.adminEmail,
        password: data.adminPassword,
        status: 'active'
      });
    }
  }

  await recordAuditLog({
    tenantId: tenant._id,
    userId: actingUserId,
    action: 'CREATE',
    module: 'tenant',
    description: `Platform Super Admin created tenant ${tenant.businessName}`
  });

  return {
    ...tenant.toObject(),
    userCount: data.adminEmail && data.adminPassword ? 1 : 0,
    adminEmail: data.adminEmail ? String(data.adminEmail).toLowerCase() : tenant.email
  };
}

async function updateTenantProfile(actingUserId, tenantId, data) {
  const validId = assertValidObjectId(tenantId, 'Tenant ID');
  const tenant = await Tenant.findById(validId);
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const allowed = ['businessName', 'ownerName', 'email', 'phone', 'gstin', 'address', 'state', 'status'];
  for (const field of allowed) {
    if (data[field] !== undefined) {
      tenant[field] = data[field];
    }
  }
  await tenant.save();

  await recordAuditLog({
    tenantId: tenant._id,
    userId: actingUserId,
    action: 'UPDATE',
    module: 'tenant',
    description: `Platform Super Admin updated tenant ${tenant.businessName}`
  });

  return tenant;
}

async function updateTenantStatus(actingUserId, tenantId, status) {
  const validId = assertValidObjectId(tenantId, 'Tenant ID');
  const tenant = await Tenant.findById(validId);
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  tenant.status = status;
  await tenant.save();

  await recordAuditLog({
    tenantId: tenant._id,
    userId: actingUserId,
    action: 'UPDATE',
    module: 'tenant',
    description: `Platform Super Admin set tenant ${tenant.businessName} status to ${status}`
  });

  return tenant;
}

async function getTenantModulesAndRoles(tenantId) {
  const validId = assertValidObjectId(tenantId, 'Tenant ID');
  const tenant = await Tenant.findById(validId).lean();
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const [roles, permissions] = await Promise.all([
    Role.find({ tenantId: tenant._id }).sort({ name: 1 }).lean(),
    Permission.find().sort({ module: 1, action: 1 }).lean()
  ]);

  const roleIds = roles.map((r) => r._id);
  const rolePerms = roleIds.length > 0
    ? await RolePermission.find({ roleId: { $in: roleIds } }).lean()
    : [];

  const permIdsByRole = new Map();
  for (const rp of rolePerms) {
    const key = String(rp.roleId);
    if (!permIdsByRole.has(key)) permIdsByRole.set(key, []);
    permIdsByRole.get(key).push(String(rp.permissionId));
  }

  return {
    tenant,
    permissions,
    roles: roles.map((role) => ({
      ...role,
      permissionIds: permIdsByRole.get(String(role._id)) || []
    }))
  };
}

async function updateTenantRolePermissions(actingUserId, tenantId, roleId, permissionIds) {
  const validTenantId = assertValidObjectId(tenantId, 'Tenant ID');
  const validRoleId = assertValidObjectId(roleId, 'Role ID');

  const role = await Role.findOne({ _id: validRoleId, tenantId: validTenantId });
  if (!role) {
    throw new ApiError(404, 'Role not found for this tenant.');
  }

  const uniqueIds = [...new Set(permissionIds.map((id) => String(assertValidObjectId(id, 'Permission ID'))))];
  const found = await Permission.find({ _id: { $in: uniqueIds } }).select('_id').lean();
  if (found.length !== uniqueIds.length) {
    throw new ApiError(400, 'One or more permission IDs are invalid.');
  }

  await RolePermission.deleteMany({ roleId: role._id });
  if (uniqueIds.length > 0) {
    await RolePermission.insertMany(
      uniqueIds.map((permissionId) => ({ roleId: role._id, permissionId }))
    );
  }

  await recordAuditLog({
    tenantId: validTenantId,
    userId: actingUserId,
    action: 'UPDATE',
    module: 'role',
    description: `Platform Super Admin updated permissions for role ${role.name}`
  });

  return getTenantModulesAndRoles(validTenantId);
}

module.exports = {
  getPlatformOverview,
  listTenants,
  createTenantWithBootstrap,
  updateTenantProfile,
  updateTenantStatus,
  getTenantModulesAndRoles,
  updateTenantRolePermissions
};
