const { body, param } = require('express-validator');

const PAYMENT_MODES = ['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'];

const paymentIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Payment ID is required.')
];

const createPaymentValidator = [
  body('paymentType').isIn(['receipt', 'payment']).withMessage('paymentType must be receipt or payment.'),
  body('partyType').isIn(['Customer', 'Supplier']).withMessage('partyType must be Customer or Supplier.'),
  body('partyId').isMongoId().withMessage('Valid partyId is required.'),
  body('paymentNumber').trim().notEmpty().withMessage('paymentNumber is required.'),
  body('paymentDate').optional().isISO8601().withMessage('paymentDate must be a valid ISO8601 date.'),
  body('amount').isFloat({ gt: 0 }).withMessage('amount must be greater than 0.'),
  body('paymentMode').isIn(PAYMENT_MODES).withMessage('Invalid paymentMode.'),
  body('reference').optional().trim().isString(),
  body('notes').optional().trim().isString(),
  body('status').optional().isIn(['pending', 'completed', 'cancelled']).withMessage('Invalid payment status.'),
  body('allocations').optional().isArray().withMessage('allocations must be an array.'),
  body('allocations.*.invoiceType').optional().isIn(['Sales', 'SalesReturn', 'Purchase', 'PurchaseReturn', 'ServiceJob']).withMessage('invoiceType must be Sales, SalesReturn, Purchase, PurchaseReturn, or ServiceJob.'),
  body('allocations.*.invoiceId').optional().isMongoId().withMessage('Valid invoiceId is required.'),
  body('allocations.*.allocatedAmount').optional().isFloat({ gt: 0 }).withMessage('allocatedAmount must be greater than 0.')
];

module.exports = {
  paymentIdParamValidator,
  createPaymentValidator
};
