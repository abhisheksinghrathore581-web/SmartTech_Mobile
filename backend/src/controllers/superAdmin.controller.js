const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const superAdminService = require('../services/superAdmin.service');

const getOverview = asyncHandler(async (_req, res) => {
  const data = await superAdminService.getPlatformOverview();
  return sendSuccess(res, {
    message: 'Platform overview retrieved.',
    data
  });
});

const listTenants = asyncHandler(async (req, res) => {
  const tenants = await superAdminService.listTenants(req.query);
  return sendSuccess(res, {
    message: 'Tenants retrieved.',
    data: tenants
  });
});

const createTenant = asyncHandler(async (req, res) => {
  const tenant = await superAdminService.createTenantWithBootstrap(req.user._id, req.body);
  return sendCreated(res, 'Tenant created successfully.', tenant);
});

const updateTenant = asyncHandler(async (req, res) => {
  const tenant = await superAdminService.updateTenantProfile(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: 'Tenant updated successfully.',
    data: tenant
  });
});

const updateTenantStatus = asyncHandler(async (req, res) => {
  const tenant = await superAdminService.updateTenantStatus(req.user._id, req.params.id, req.body.status);
  return sendSuccess(res, {
    message: `Tenant status updated to ${tenant.status}.`,
    data: tenant
  });
});

const getTenantModules = asyncHandler(async (req, res) => {
  const data = await superAdminService.getTenantModulesAndRoles(req.params.id);
  return sendSuccess(res, {
    message: 'Tenant roles and modules retrieved.',
    data
  });
});

const updateTenantRolePermissions = asyncHandler(async (req, res) => {
  const data = await superAdminService.updateTenantRolePermissions(
    req.user._id,
    req.params.id,
    req.params.roleId,
    req.body.permissionIds
  );
  return sendSuccess(res, {
    message: 'Tenant role permissions updated.',
    data
  });
});

const updateTenantModules = asyncHandler(async (req, res) => {
  const data = await superAdminService.updateTenantModuleEntitlements(
    req.user._id,
    req.params.id,
    req.body.enabledModules
  );
  return sendSuccess(res, {
    message: 'Tenant module entitlements updated.',
    data
  });
});

module.exports = {
  getOverview,
  listTenants,
  createTenant,
  updateTenant,
  updateTenantStatus,
  getTenantModules,
  updateTenantRolePermissions,
  updateTenantModules
};
