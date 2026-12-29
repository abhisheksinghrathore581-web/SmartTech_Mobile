const express = require('express');
const purchaseReturnController = require('../controllers/purchaseReturn.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  purchaseReturnIdParamValidator,
  createPurchaseReturnValidator
} = require('../validators/purchaseReturn.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('purchase_return', 'read'), purchaseReturnController.listPurchaseReturns);
router.get('/:id', authorize('purchase_return', 'read'), purchaseReturnIdParamValidator, validateRequest, purchaseReturnController.getPurchaseReturn);
router.post('/', authorize('purchase_return', 'create'), createPurchaseReturnValidator, validateRequest, purchaseReturnController.createPurchaseReturn);

module.exports = router;
