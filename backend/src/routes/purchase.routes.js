const express = require('express');
const purchaseController = require('../controllers/purchase.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  purchaseIdParamValidator,
  createPurchaseValidator
} = require('../validators/purchase.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('purchase', 'read'), purchaseController.listPurchases);
router.get('/:id', authorize('purchase', 'read'), purchaseIdParamValidator, validateRequest, purchaseController.getPurchase);
router.post('/', authorize('purchase', 'create'), createPurchaseValidator, validateRequest, purchaseController.createPurchase);

module.exports = router;
