const Permission = require('../models/permission.model');

const MODULE_ACTIONS = {
  dashboard: ['read'],
  tenant: ['read', 'update'],
  tenant_setting: ['read', 'update'],
  role: ['create', 'read', 'update', 'delete'],
  permission: ['read'],
  user: ['create', 'read', 'update', 'delete'],
  staff: ['create', 'read', 'update', 'delete'],
  brand: ['create', 'read', 'update', 'delete'],
  category: ['create', 'read', 'update', 'delete'],
  product: ['create', 'read', 'update', 'delete'],
  customer: ['create', 'read', 'update', 'delete'],
  supplier: ['create', 'read', 'update', 'delete'],
  purchase: ['create', 'read', 'update', 'delete'],
  purchase_return: ['create', 'read', 'update'],
  imei: ['create', 'read', 'update'],
  stock_adjustment: ['create', 'read', 'update'],
  stock_movement: ['read'],
  sales: ['create', 'read', 'update', 'delete'],
  sales_return: ['create', 'read', 'update'],
  payment: ['create', 'read', 'update'],
  payment_allocation: ['create', 'read', 'delete'],
  expense: ['create', 'read', 'update', 'delete'],
  service_job: ['create', 'read', 'update', 'delete'],
  audit_log: ['read']
};

/**
 * Idempotently seed predefined RBAC permission records.
 * @returns {Promise<Map<string, import('mongoose').Document>>}
 */
async function seedPermissions() {
  const permissionMap = new Map();

  for (const [moduleName, actions] of Object.entries(MODULE_ACTIONS)) {
    for (const action of actions) {
      const key = `${moduleName}:${action}`;
      const permission = await Permission.findOneAndUpdate(
        { module: moduleName, action },
        {
          $setOnInsert: {
            module: moduleName,
            action,
            description: `Allow ${action} operations on ${moduleName.replace(/_/g, ' ')}`
          }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      permissionMap.set(key, permission);
    }
  }

  return permissionMap;
}

module.exports = {
  MODULE_ACTIONS,
  seedPermissions
};
