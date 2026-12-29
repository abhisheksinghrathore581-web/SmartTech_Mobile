const express = require('express');
const paymentAllocationController = require('../controllers/paymentAllocation.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  paymentAllocationIdParamValidator,
  createPaymentAllocationValidator
} = require('../validators/paymentAllocation.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('payment_allocation', 'read'), paymentAllocationController.listPaymentAllocations);
router.post('/', authorize('payment_allocation', 'create'), createPaymentAllocationValidator, validateRequest, paymentAllocationController.createPaymentAllocation);
router.delete('/:id', authorize('payment_allocation', 'delete'), paymentAllocationIdParamValidator, validateRequest, paymentAllocationController.deletePaymentAllocation);

module.exports = router;
