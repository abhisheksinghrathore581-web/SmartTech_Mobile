const express = require('express');
const imeiController = require('../controllers/imei.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  imeiIdParamValidator,
  createImeiValidator,
  updateImeiValidator
} = require('../validators/imei.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('imei', 'read'), imeiController.listImeis);
router.get('/:id', authorize('imei', 'read'), imeiIdParamValidator, validateRequest, imeiController.getImei);
router.post('/', authorize('imei', 'create'), createImeiValidator, validateRequest, imeiController.createImei);
router.put('/:id', authorize('imei', 'update'), updateImeiValidator, validateRequest, imeiController.updateImei);

module.exports = router;
