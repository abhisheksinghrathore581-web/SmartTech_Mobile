const express = require('express');
const tenantController = require('../controllers/tenant.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const { updateTenantValidator } = require('../validators/tenant.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('tenant', 'read'), tenantController.getTenant);
router.put('/', authorize('tenant', 'update'), updateTenantValidator, validateRequest, tenantController.updateTenant);

module.exports = router;
