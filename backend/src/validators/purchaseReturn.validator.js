const { body, param } = require('express-validator');

const purchaseReturnIdParamValidator = [
  param('id').isMongoId().withMessage('Valid PurchaseReturn ID is required.')
];

const createPurchaseReturnValidator = [
  body('purchaseId').isMongoId().withMessage('Valid purchaseId is required.'),
  body('returnNumber').trim().notEmpty().withMessage('returnNumber is required.'),
  body('returnDate').optional().isISO8601().withMessage('returnDate must be a valid ISO8601 date.'),
  body('reason').trim().notEmpty().withMessage('Return reason is required.'),
  body('status').optional().isIn(['draft', 'completed']).withMessage('Invalid purchase return status.'),
  body('items').isArray({ min: 1 }).withMessage('items array with at least one item is required.'),
  body('items.*.purchaseItemId').isMongoId().withMessage('Each item requires a valid purchaseItemId.'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Each item quantity must be at least 1.'),
  body('items.*.unitPrice').optional().isFloat({ min: 0 }).withMessage('unitPrice must be non-negative.'),
  body('items.*.discount').optional().isFloat({ min: 0 }).withMessage('discount must be non-negative.'),
  body('items.*.gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('gstRate must be between 0 and 100.'),
  body('items.*.imeiIds').optional().isArray().withMessage('imeiIds must be an array.'),
  body('items.*.imeiIds.*').optional().isMongoId().withMessage('Each imeiId must be a valid MongoDB ObjectId.')
];

module.exports = {
  purchaseReturnIdParamValidator,
  createPurchaseReturnValidator
};
