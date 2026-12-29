const express = require('express');
const salesReturnController = require('../controllers/salesReturn.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  salesReturnIdParamValidator,
  createSalesReturnValidator
} = require('../validators/salesReturn.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('sales_return', 'read'), salesReturnController.listSalesReturns);
router.get('/:id', authorize('sales_return', 'read'), salesReturnIdParamValidator, validateRequest, salesReturnController.getSalesReturn);
router.post('/', authorize('sales_return', 'create'), createSalesReturnValidator, validateRequest, salesReturnController.createSalesReturn);

module.exports = router;
