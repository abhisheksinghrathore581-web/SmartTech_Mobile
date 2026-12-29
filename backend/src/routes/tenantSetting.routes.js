const express = require('express');
const tenantSettingController = require('../controllers/tenantSetting.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const { upsertTenantSettingValidator } = require('../validators/tenantSetting.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('tenant_setting', 'read'), tenantSettingController.getTenantSetting);
router.put('/', authorize('tenant_setting', 'update'), upsertTenantSettingValidator, validateRequest, tenantSettingController.upsertTenantSetting);

module.exports = router;
