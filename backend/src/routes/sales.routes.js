const express = require('express');
const salesController = require('../controllers/sales.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  salesIdParamValidator,
  createSalesValidator,
  updateSalesValidator
} = require('../validators/sales.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('sales', 'read'), salesController.listSales);
router.get('/:id', authorize('sales', 'read'), salesIdParamValidator, validateRequest, salesController.getSale);
router.post('/', authorize('sales', 'create'), createSalesValidator, validateRequest, salesController.createSale);
router.put('/:id', authorize('sales', 'update'), updateSalesValidator, validateRequest, salesController.updateSale);
router.patch('/:id/cancel', authorize('sales', 'update'), salesIdParamValidator, validateRequest, salesController.cancelSale);

module.exports = router;
