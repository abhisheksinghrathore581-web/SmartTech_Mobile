const Role = require('../models/role.model');

const PLATFORM_ROLES = [
  {
    name: 'Super Admin',
    description: 'Platform super administrator with full access across all modules, settings, and RBAC controls',
    isActive: true
  }
];

const PREDEFINED_ROLES = [
  {
    name: 'Owner',
    description: 'Full store owner access across all modules and settings',
    isActive: true
  },
  {
    name: 'Manager',
    description: 'Store operations manager with access to inventory, sales, purchases, and staff',
    isActive: true
  },
  {
    name: 'Sales Executive',
    description: 'Handles customers, billing, sales returns, and customer receipts',
    isActive: true
  },
  {
    name: 'Inventory Staff',
    description: 'Manages products, purchases, purchase returns, IMEI tracking, and stock adjustments',
    isActive: true
  },
  {
    name: 'Service Technician',
    description: 'Manages repair and warranty service jobs',
    isActive: true
  },
  {
    name: 'Accountant',
    description: 'Manages payments, invoice allocations, expenses, and financial records',
    isActive: true
  }
];

/**
 * Idempotently seed global platform roles (tenantId: null) and tenant-scoped roles.
 * Also migrates any legacy tenant-scoped Super Admin role to tenantId: null cleanly.
 * @param {import('mongoose').Types.ObjectId} tenantId
 * @returns {Promise<Map<string, import('mongoose').Document>>}
 */
async function seedRoles(tenantId) {
  await Role.syncIndexes();
  const roleMap = new Map();

  for (const roleDef of PLATFORM_ROLES) {
    let role = await Role.findOne({ name: roleDef.name, tenantId: null });
    if (!role) {
      const legacy = await Role.findOne({ name: roleDef.name });
      if (legacy) {
        legacy.tenantId = null;
        legacy.description = roleDef.description;
        legacy.isActive = roleDef.isActive;
        await legacy.save();
        role = legacy;
      } else {
        role = await Role.create({
          tenantId: null,
          name: roleDef.name,
          description: roleDef.description,
          isActive: roleDef.isActive
        });
      }
    }
    roleMap.set(role.name, role);
  }

  for (const roleDef of PREDEFINED_ROLES) {
    const role = await Role.findOneAndUpdate(
      { tenantId, name: roleDef.name },
      {
        $setOnInsert: {
          tenantId,
          name: roleDef.name,
          description: roleDef.description,
          isActive: roleDef.isActive
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    roleMap.set(role.name, role);
  }

  return roleMap;
}

module.exports = {
  PLATFORM_ROLES,
  PREDEFINED_ROLES,
  seedRoles
};
