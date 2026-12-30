const { body, param } = require('express-validator');

const PAYMENT_MODES = ['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'];

const salesReturnIdParamValidator = [
  param('id').isMongoId().withMessage('Valid SalesReturn ID is required.')
];

const createSalesReturnValidator = [
  body('salesId').isMongoId().withMessage('Valid salesId is required.'),
  body('returnNumber').trim().notEmpty().withMessage('returnNumber is required.'),
  body('returnDate').optional().isISO8601().withMessage('returnDate must be a valid ISO8601 date.'),
  body('reason').trim().notEmpty().withMessage('Return reason is required.'),
  body('status').optional().isIn(['draft', 'completed']).withMessage('Invalid sales return status.'),
  body('refundAmount').optional().isFloat({ min: 0 }).withMessage('refundAmount must be non-negative.'),
  body('refundPaymentMode').optional({ nullable: true }).isIn(PAYMENT_MODES).withMessage('Invalid refundPaymentMode.'),
  body('refundPaymentNumber').optional().trim().isString(),
  body('refundReference').optional().trim().isString(),
  body('refundNotes').optional().trim().isString(),
  body('items').isArray({ min: 1 }).withMessage('items array with at least one item is required.'),
  body('items.*.salesItemId').isMongoId().withMessage('Each item requires a valid salesItemId.'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Each item quantity must be at least 1.'),
  body('items.*.unitPrice').optional().isFloat({ min: 0 }).withMessage('unitPrice must be non-negative.'),
  body('items.*.discount').optional().isFloat({ min: 0 }).withMessage('discount must be non-negative.'),
  body('items.*.gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('gstRate must be between 0 and 100.'),
  body('items.*.imeiIds').optional().isArray().withMessage('imeiIds must be an array.'),
  body('items.*.imeiIds.*').optional().isMongoId().withMessage('Each imeiId must be a valid MongoDB ObjectId.')
];

module.exports = {
  salesReturnIdParamValidator,
  createSalesReturnValidator
};
