const express = require('express');
const superAdminController = require('../controllers/superAdmin.controller');
const authenticate = require('../middlewares/auth.middleware');
const requirePlatformSuperAdmin = require('../middlewares/superAdmin.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  tenantIdParamValidator,
  createTenantValidator,
  updateTenantValidator,
  updateTenantStatusValidator,
  updateTenantRolePermissionsValidator,
  updateTenantModulesValidator
} = require('../validators/superAdmin.validator');

const router = express.Router();

router.use(authenticate, requirePlatformSuperAdmin);

router.get('/overview', superAdminController.getOverview);
router.get('/tenants', superAdminController.listTenants);
router.post('/tenants', createTenantValidator, validateRequest, superAdminController.createTenant);
router.put('/tenants/:id', updateTenantValidator, validateRequest, superAdminController.updateTenant);
router.patch('/tenants/:id/status', updateTenantStatusValidator, validateRequest, superAdminController.updateTenantStatus);
router.get('/tenants/:id/modules', tenantIdParamValidator, validateRequest, superAdminController.getTenantModules);
router.put('/tenants/:id/modules', updateTenantModulesValidator, validateRequest, superAdminController.updateTenantModules);
router.put(
  '/tenants/:id/roles/:roleId/permissions',
  updateTenantRolePermissionsValidator,
  validateRequest,
  superAdminController.updateTenantRolePermissions
);

module.exports = router;
