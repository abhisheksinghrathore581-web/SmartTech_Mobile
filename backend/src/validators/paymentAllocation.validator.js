const { body, param } = require('express-validator');

const paymentAllocationIdParamValidator = [
  param('id').isMongoId().withMessage('Valid PaymentAllocation ID is required.')
];

const createPaymentAllocationValidator = [
  body('paymentId').isMongoId().withMessage('Valid paymentId is required.'),
  body('invoiceType').isIn(['Sales', 'Purchase']).withMessage('invoiceType must be Sales or Purchase.'),
  body('invoiceId').isMongoId().withMessage('Valid invoiceId is required.'),
  body('allocatedAmount').isFloat({ gt: 0 }).withMessage('allocatedAmount must be greater than 0.'),
  body('allocatedDate').optional().isISO8601().withMessage('allocatedDate must be a valid ISO8601 date.')
];

module.exports = {
  paymentAllocationIdParamValidator,
  createPaymentAllocationValidator
};
