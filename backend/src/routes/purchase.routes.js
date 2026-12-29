const express = require('express');
const purchaseController = require('../controllers/purchase.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  purchaseIdParamValidator,
  createPurchaseValidator,
  updatePurchaseValidator
} = require('../validators/purchase.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('purchase', 'read'), purchaseController.listPurchases);
router.get('/:id', authorize('purchase', 'read'), purchaseIdParamValidator, validateRequest, purchaseController.getPurchase);
router.post('/', authorize('purchase', 'create'), createPurchaseValidator, validateRequest, purchaseController.createPurchase);
router.put('/:id', authorize('purchase', 'update'), updatePurchaseValidator, validateRequest, purchaseController.updatePurchase);
router.patch('/:id/cancel', authorize('purchase', 'update'), purchaseIdParamValidator, validateRequest, purchaseController.cancelPurchase);

module.exports = router;
