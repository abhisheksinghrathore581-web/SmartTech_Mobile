const env = require('../config/environment.config');
const { connectDatabase, disconnectDatabase } = require('../config/database.config');
const User = require('../models/user.model');
const { seedTenant } = require('./tenant.seed');
const { seedTenantSetting } = require('./tenantSetting.seed');
const { seedRoles } = require('./roles.seed');
const { seedPermissions } = require('./permissions.seed');
const { seedRolePermissions } = require('./rolePermissions.seed');

/**
 * Run all idempotent database seeds in strict dependency order.
 * Optionally creates an initial Owner user when SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are set.
 */
async function runSeeds() {
  const tenant = await seedTenant();
  const tenantSetting = await seedTenantSetting(tenant._id);
  const roleMap = await seedRoles(tenant._id);
  const permissionMap = await seedPermissions();
  const rolePermissionCount = await seedRolePermissions(roleMap, permissionMap);

  let adminUser = null;
  const seedAdminEmail = process.env.SEED_ADMIN_EMAIL ? process.env.SEED_ADMIN_EMAIL.trim().toLowerCase() : '';
  const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD ? process.env.SEED_ADMIN_PASSWORD.trim() : '';

  if (seedAdminEmail && seedAdminPassword) {
    const ownerRole = roleMap.get('Owner');
    if (ownerRole) {
      const existingAdmin = await User.findOne({ email: seedAdminEmail });
      if (!existingAdmin) {
        adminUser = await User.create({
          tenantId: tenant._id,
          roleId: ownerRole._id,
          email: seedAdminEmail,
          password: seedAdminPassword,
          status: 'active'
        });
      } else {
        adminUser = existingAdmin;
      }
    }
  }

  return {
    tenant,
    tenantSetting,
    rolesCount: roleMap.size,
    permissionsCount: permissionMap.size,
    rolePermissionCount,
    adminBootstrapped: Boolean(adminUser)
  };
}

if (require.main === module) {
  (async () => {
    try {
      await connectDatabase(env.mongoUri);
      const summary = await runSeeds();
      console.log('Seed completed successfully:', {
        tenantId: summary.tenant._id.toString(),
        rolesCount: summary.rolesCount,
        permissionsCount: summary.permissionsCount,
        rolePermissionCount: summary.rolePermissionCount,
        adminBootstrapped: summary.adminBootstrapped
      });
      await disconnectDatabase();
      process.exit(0);
    } catch (error) {
      console.error('Seed execution failed:', error.message);
      await disconnectDatabase();
      process.exit(1);
    }
  })();
}

module.exports = {
  runSeeds
};
