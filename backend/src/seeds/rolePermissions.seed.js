const RolePermission = require('../models/rolePermission.model');

const ROLE_PERMISSION_MATRIX = {
  'Super Admin': '*',
  Owner: '*',
  Manager: [
    'dashboard:read',
    'tenant:read',
    'tenant_setting:read',
    'tenant_setting:update',
    'role:read',
    'permission:read',
    'user:create', 'user:read', 'user:update',
    'staff:create', 'staff:read', 'staff:update', 'staff:delete',
    'brand:create', 'brand:read', 'brand:update', 'brand:delete',
    'category:create', 'category:read', 'category:update', 'category:delete',
    'product:create', 'product:read', 'product:update', 'product:delete',
    'customer:create', 'customer:read', 'customer:update', 'customer:delete',
    'supplier:create', 'supplier:read', 'supplier:update', 'supplier:delete',
    'purchase:create', 'purchase:read', 'purchase:update',
    'purchase_return:create', 'purchase_return:read', 'purchase_return:update',
    'imei:create', 'imei:read', 'imei:update',
    'stock_adjustment:create', 'stock_adjustment:read', 'stock_adjustment:update',
    'stock_movement:read',
    'sales:create', 'sales:read', 'sales:update',
    'sales_return:create', 'sales_return:read', 'sales_return:update',
    'payment:create', 'payment:read', 'payment:update',
    'payment_allocation:create', 'payment_allocation:read', 'payment_allocation:delete',
    'expense:create', 'expense:read', 'expense:update', 'expense:delete',
    'service_job:create', 'service_job:read', 'service_job:update', 'service_job:delete',
    'audit_log:read'
  ],
  'Sales Executive': [
    'dashboard:read',
    'brand:read',
    'category:read',
    'product:read',
    'imei:read',
    'customer:create', 'customer:read', 'customer:update',
    'sales:create', 'sales:read',
    'sales_return:create', 'sales_return:read',
    'payment:create', 'payment:read',
    'payment_allocation:create', 'payment_allocation:read',
    'service_job:create', 'service_job:read'
  ],
  'Inventory Staff': [
    'dashboard:read',
    'brand:create', 'brand:read', 'brand:update',
    'category:create', 'category:read', 'category:update',
    'product:create', 'product:read', 'product:update',
    'supplier:create', 'supplier:read', 'supplier:update',
    'purchase:create', 'purchase:read', 'purchase:update',
    'purchase_return:create', 'purchase_return:read',
    'imei:create', 'imei:read', 'imei:update',
    'stock_adjustment:create', 'stock_adjustment:read',
    'stock_movement:read'
  ],
  'Service Technician': [
    'dashboard:read',
    'customer:read',
    'product:read',
    'imei:read',
    'staff:read',
    'service_job:create', 'service_job:read', 'service_job:update'
  ],
  Accountant: [
    'dashboard:read',
    'customer:read',
    'supplier:read',
    'purchase:read',
    'purchase_return:read',
    'sales:read',
    'sales_return:read',
    'payment:create', 'payment:read', 'payment:update',
    'payment_allocation:create', 'payment_allocation:read', 'payment_allocation:delete',
    'expense:create', 'expense:read', 'expense:update', 'expense:delete',
    'audit_log:read'
  ]
};

/**
 * Idempotently seed explicit RolePermission mappings without granting all permissions blindly.
 * @param {Map<string, import('mongoose').Document>} roleMap
 * @param {Map<string, import('mongoose').Document>} permissionMap
 */
async function seedRolePermissions(roleMap, permissionMap) {
  let mappedCount = 0;

  for (const [roleName, assignedKeys] of Object.entries(ROLE_PERMISSION_MATRIX)) {
    const role = roleMap.get(roleName);
    if (!role) {
      continue;
    }

    const permissionKeys = assignedKeys === '*'
      ? Array.from(permissionMap.keys())
      : assignedKeys;

    for (const key of permissionKeys) {
      const permission = permissionMap.get(key);
      if (!permission) {
        continue;
      }

      await RolePermission.findOneAndUpdate(
        { roleId: role._id, permissionId: permission._id },
        {
          $setOnInsert: {
            roleId: role._id,
            permissionId: permission._id
          }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      mappedCount += 1;
    }
  }

  return mappedCount;
}

module.exports = {
  ROLE_PERMISSION_MATRIX,
  seedRolePermissions
};
