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
 * Optionally creates initial Owner (tenant-scoped) and Super Admin (tenantId: null) users.
 */
async function bootstrapSeededUser({ tenantId = null, role, email, password }) {
  if (!role || !email || !password) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    let updated = false;
    if ((existing.tenantId ? String(existing.tenantId) : null) !== (tenantId ? String(tenantId) : null)) {
      existing.tenantId = tenantId;
      updated = true;
    }
    if (String(existing.roleId) !== String(role._id)) {
      existing.roleId = role._id;
      updated = true;
    }
    if (updated) {
      await existing.save();
    }
    return existing;
  }

  return User.create({
    tenantId,
    roleId: role._id,
    email: normalizedEmail,
    password: password.trim(),
    status: 'active'
  });
}

async function runSeeds() {
  await User.syncIndexes();
  const tenant = await seedTenant();
  const tenantSetting = await seedTenantSetting(tenant._id);
  const roleMap = await seedRoles(tenant._id);
  const permissionMap = await seedPermissions();
  const rolePermissionCount = await seedRolePermissions(roleMap, permissionMap);

  const seedAdminEmail = process.env.SEED_ADMIN_EMAIL || '';
  const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD || '';
  const seedSuperAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL || '';
  const seedSuperAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD || '';

  const [adminUser, superAdminUser] = await Promise.all([
    bootstrapSeededUser({
      tenantId: tenant._id,
      role: roleMap.get('Owner'),
      email: seedAdminEmail,
      password: seedAdminPassword
    }),
    bootstrapSeededUser({
      tenantId: null,
      role: roleMap.get('Super Admin'),
      email: seedSuperAdminEmail,
      password: seedSuperAdminPassword
    })
  ]);

  return {
    tenant,
    tenantSetting,
    rolesCount: roleMap.size,
    permissionsCount: permissionMap.size,
    rolePermissionCount,
    adminBootstrapped: Boolean(adminUser),
    superAdminBootstrapped: Boolean(superAdminUser)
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
        adminBootstrapped: summary.adminBootstrapped,
        superAdminBootstrapped: summary.superAdminBootstrapped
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
