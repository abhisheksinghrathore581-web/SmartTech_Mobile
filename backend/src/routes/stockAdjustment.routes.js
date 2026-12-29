const express = require('express');
const stockAdjustmentController = require('../controllers/stockAdjustment.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  stockAdjustmentIdParamValidator,
  createStockAdjustmentValidator
} = require('../validators/stockAdjustment.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('stock_adjustment', 'read'), stockAdjustmentController.listStockAdjustments);
router.get('/:id', authorize('stock_adjustment', 'read'), stockAdjustmentIdParamValidator, validateRequest, stockAdjustmentController.getStockAdjustment);
router.post('/', authorize('stock_adjustment', 'create'), createStockAdjustmentValidator, validateRequest, stockAdjustmentController.createStockAdjustment);

module.exports = router;
