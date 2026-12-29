const express = require('express');
const roleController = require('../controllers/role.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  roleIdParamValidator,
  createRoleValidator,
  updateRoleValidator,
  assignPermissionsValidator
} = require('../validators/role.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('role', 'read'), roleController.listRoles);
router.get('/:id', authorize('role', 'read'), roleIdParamValidator, validateRequest, roleController.getRole);
router.post('/', authorize('role', 'create'), createRoleValidator, validateRequest, roleController.createRole);
router.put('/:id', authorize('role', 'update'), updateRoleValidator, validateRequest, roleController.updateRole);
router.put('/:id/permissions', authorize('role', 'update'), assignPermissionsValidator, validateRequest, roleController.assignPermissions);
router.delete('/:id', authorize('role', 'delete'), roleIdParamValidator, validateRequest, roleController.deleteRole);

module.exports = router;
