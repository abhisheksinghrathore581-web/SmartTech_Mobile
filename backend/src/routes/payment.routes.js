const express = require('express');
const paymentController = require('../controllers/payment.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  paymentIdParamValidator,
  createPaymentValidator
} = require('../validators/payment.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('payment', 'read'), paymentController.listPayments);
router.get('/:id', authorize('payment', 'read'), paymentIdParamValidator, validateRequest, paymentController.getPayment);
router.post('/', authorize('payment', 'create'), createPaymentValidator, validateRequest, paymentController.createPayment);
router.patch('/:id/cancel', authorize('payment', 'update'), paymentIdParamValidator, validateRequest, paymentController.cancelPayment);

module.exports = router;
