const Tenant = require('../models/tenant.model');
const User = require('../models/user.model');
const Product = require('../models/product.model');
const Role = require('../models/role.model');
const Permission = require('../models/permission.model');
const RolePermission = require('../models/rolePermission.model');
const { seedTenantSetting } = require('../seeds/tenantSetting.seed');
const { seedRoles } = require('../seeds/roles.seed');
const { seedPermissions } = require('../seeds/permissions.seed');
const { ROLE_PERMISSION_MATRIX, seedRolePermissions } = require('../seeds/rolePermissions.seed');
const { recordAuditLog } = require('./auditLog.service');
const { ApiError } = require('../utils/apiResponse.util');
const { assertValidObjectId } = require('../utils/referenceValidator.util');

const ERP_MODULE_MAP = {
  dashboard: ['dashboard'],
  master_data: ['product', 'brand', 'category', 'customer', 'supplier'],
  purchases: ['purchase', 'purchase_return'],
  inventory: ['stock_adjustment', 'stock_movement', 'imei'],
  sales: ['sales', 'sales_return'],
  warranty: ['service_job'],
  accounts: ['payment', 'payment_allocation', 'expense'],
  reports: ['audit_log'],
  staff: ['staff', 'user', 'role', 'permission'],
  settings: ['tenant', 'tenant_setting']
};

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
    adminEmail: adminEmailByTenant.get(String(t._id)) || null
  }));
}

async function createTenantWithBootstrap(actingUserId, data) {
  const adminEmail = data.adminEmail ? String(data.adminEmail).trim().toLowerCase() : '';
  const adminPassword = data.adminPassword ? String(data.adminPassword) : '';

  if ((adminEmail && !adminPassword) || (!adminEmail && adminPassword)) {
    throw new ApiError(400, 'Both Admin Login Email and Admin Password are required to create the initial Owner account.');
  }

  if (adminEmail) {
    const existingUser = await User.findOne({ email: adminEmail }).select('_id').lean();
    if (existingUser) {
      throw new ApiError(409, 'An account with this Admin Login Email already exists.');
    }
  }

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

  if (adminEmail && adminPassword) {
    const ownerRole = roleMap.get('Owner');
    if (ownerRole) {
      await User.create({
        tenantId: tenant._id,
        roleId: ownerRole._id,
        email: adminEmail,
        password: adminPassword,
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
    userCount: adminEmail && adminPassword ? 1 : 0,
    adminEmail: adminEmail || null
  };
}

async function updateTenantProfile(actingUserId, tenantId, data) {
  const validId = assertValidObjectId(tenantId, 'Tenant ID');
  const tenant = await Tenant.findById(validId);
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const nextAdminEmail = data.adminEmail !== undefined
    ? String(data.adminEmail || '').trim().toLowerCase()
    : undefined;
  const nextAdminPassword = data.adminPassword !== undefined
    ? String(data.adminPassword || '')
    : undefined;

  let ownerRole = await Role.findOne({ tenantId: tenant._id, name: 'Owner' });
  let ownerUser = ownerRole
    ? await User.findOne({ tenantId: tenant._id, roleId: ownerRole._id }).sort({ createdAt: 1 })
    : null;

  if (ownerUser) {
    if (nextAdminEmail && nextAdminEmail !== ownerUser.email) {
      const conflictUser = await User.findOne({
        email: nextAdminEmail,
        _id: { $ne: ownerUser._id }
      })
        .select('_id')
        .lean();
      if (conflictUser) {
        throw new ApiError(409, 'An account with this Admin Login Email already exists.');
      }
    }
  } else if (nextAdminPassword || nextAdminEmail) {
    if (!nextAdminEmail || !nextAdminPassword) {
      throw new ApiError(
        400,
        'Both Admin Login Email and Admin Password (min 6 chars) are required to create the initial Owner login.'
      );
    }
    const conflictUser = await User.findOne({ email: nextAdminEmail }).select('_id').lean();
    if (conflictUser) {
      throw new ApiError(409, 'An account with this Admin Login Email already exists.');
    }
  }

  const allowed = ['businessName', 'ownerName', 'email', 'phone', 'gstin', 'address', 'state', 'status'];
  for (const field of allowed) {
    if (data[field] !== undefined) {
      tenant[field] = data[field];
    }
  }
  await tenant.save();

  let credentialsUpdated = false;
  if (ownerUser) {
    if (nextAdminEmail && nextAdminEmail !== ownerUser.email) {
      ownerUser.email = nextAdminEmail;
      credentialsUpdated = true;
    }
    if (nextAdminPassword) {
      ownerUser.password = nextAdminPassword;
      credentialsUpdated = true;
    }
    if (credentialsUpdated) {
      await ownerUser.save();
    }
  } else if (nextAdminEmail && nextAdminPassword) {
    if (!ownerRole) {
      const roleMap = await seedRoles(tenant._id);
      const permissionMap = await seedPermissions();
      await seedRolePermissions(roleMap, permissionMap);
      ownerRole = roleMap.get('Owner');
    }
    if (ownerRole) {
      ownerUser = await User.create({
        tenantId: tenant._id,
        roleId: ownerRole._id,
        email: nextAdminEmail,
        password: nextAdminPassword,
        status: 'active'
      });
      credentialsUpdated = true;
    }
  }

  await recordAuditLog({
    tenantId: tenant._id,
    userId: actingUserId,
    action: 'UPDATE',
    module: 'tenant',
    description: credentialsUpdated
      ? `Platform Super Admin updated tenant ${tenant.businessName} and Owner login credentials`
      : `Platform Super Admin updated tenant ${tenant.businessName}`
  });

  return {
    ...tenant.toObject(),
    adminEmail: ownerUser ? ownerUser.email : null
  };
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

  const permById = new Map(permissions.map((p) => [String(p._id), p]));
  const enrichedRoles = roles.map((role) => ({
    ...role,
    permissionIds: permIdsByRole.get(String(role._id)) || []
  }));

  const ownerRole = enrichedRoles.find((r) => r.name === 'Owner') || enrichedRoles[0];
  const ownerModuleSet = new Set();
  if (ownerRole) {
    for (const pid of ownerRole.permissionIds) {
      const p = permById.get(pid);
      if (p) ownerModuleSet.add(p.module);
    }
  }

  const enabledModules = Object.entries(ERP_MODULE_MAP)
    .filter(([, backendMods]) => backendMods.some((m) => ownerModuleSet.has(m)))
    .map(([key]) => key);

  return {
    tenant,
    permissions,
    roles: enrichedRoles,
    enabledModules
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

async function updateTenantModuleEntitlements(actingUserId, tenantId, enabledModules = []) {
  const validTenantId = assertValidObjectId(tenantId, 'Tenant ID');
  const current = await getTenantModulesAndRoles(validTenantId);
  const { tenant, permissions, roles, enabledModules: prevEnabledModules } = current;

  const prevEnabledSet = new Set(prevEnabledModules);
  const nextEnabledSet = new Set(
    (Array.isArray(enabledModules) ? enabledModules : []).filter((key) =>
      Object.prototype.hasOwnProperty.call(ERP_MODULE_MAP, key)
    )
  );

  const enabledBackendModules = new Set();
  const newlyEnabledBackendModules = new Set();
  for (const key of nextEnabledSet) {
    for (const mod of ERP_MODULE_MAP[key]) {
      enabledBackendModules.add(mod);
      if (!prevEnabledSet.has(key)) {
        newlyEnabledBackendModules.add(mod);
      }
    }
  }

  const permById = new Map(permissions.map((p) => [String(p._id), p]));
  const permByKey = new Map(permissions.map((p) => [`${p.module}:${p.action}`, String(p._id)]));

  for (const role of roles) {
    let nextIds;
    if (role.name === 'Owner') {
      nextIds = permissions
        .filter((p) => enabledBackendModules.has(p.module))
        .map((p) => String(p._id));
    } else {
      const keptSet = new Set(
        (role.permissionIds || []).filter((pid) => {
          const p = permById.get(String(pid));
          return p && enabledBackendModules.has(p.module);
        })
      );

      if (newlyEnabledBackendModules.size > 0) {
        const matrix = ROLE_PERMISSION_MATRIX[role.name];
        const restoreList =
          matrix === '*'
            ? Array.from(permByKey.keys())
            : Array.isArray(matrix)
              ? matrix
              : [];
        for (const permKey of restoreList) {
          const modName = permKey.split(':')[0];
          if (newlyEnabledBackendModules.has(modName)) {
            const pid = permByKey.get(permKey);
            if (pid) keptSet.add(pid);
          }
        }
      }

      nextIds = Array.from(keptSet);
    }

    await RolePermission.deleteMany({ roleId: role._id });
    if (nextIds.length > 0) {
      await RolePermission.insertMany(
        nextIds.map((permissionId) => ({ roleId: role._id, permissionId }))
      );
    }
  }

  await recordAuditLog({
    tenantId: validTenantId,
    userId: actingUserId,
    action: 'UPDATE',
    module: 'tenant',
    description: `Platform Super Admin updated module entitlements for ${tenant.businessName}: ${Array.from(nextEnabledSet).join(', ') || 'none'}`
  });

  return getTenantModulesAndRoles(validTenantId);
}

module.exports = {
  ERP_MODULE_MAP,
  getPlatformOverview,
  listTenants,
  createTenantWithBootstrap,
  updateTenantProfile,
  updateTenantStatus,
  getTenantModulesAndRoles,
  updateTenantRolePermissions,
  updateTenantModuleEntitlements
};
