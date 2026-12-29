const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const roleService = require('../services/role.service');

const listRoles = asyncHandler(async (req, res) => {
  const result = await roleService.listRoles(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Roles retrieved.', data: result.items, meta: result.meta });
});

const getRole = asyncHandler(async (req, res) => {
  const role = await roleService.getRoleWithPermissions(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Role retrieved.', data: role });
});

const createRole = asyncHandler(async (req, res) => {
  const role = await roleService.createRole(req.tenantId, req.body);
  return sendCreated(res, 'Role created successfully.', role);
});

const updateRole = asyncHandler(async (req, res) => {
  const role = await roleService.updateRole(req.tenantId, req.params.id, req.body);
  return sendSuccess(res, { message: 'Role updated successfully.', data: role });
});

const deleteRole = asyncHandler(async (req, res) => {
  const result = await roleService.deleteRole(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Role deleted successfully.', data: result });
});

const assignPermissions = asyncHandler(async (req, res) => {
  const role = await roleService.assignPermissionsToRole(req.tenantId, req.params.id, req.body.permissionIds);
  return sendSuccess(res, { message: 'Role permissions updated successfully.', data: role });
});

module.exports = {
  listRoles,
  getRole,
  createRole,
  updateRole,
  deleteRole,
  assignPermissions
};
