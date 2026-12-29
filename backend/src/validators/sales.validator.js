const { body, param } = require('express-validator');

const salesIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Sales ID is required.')
];

const createSalesValidator = [
  body('customerId').isMongoId().withMessage('Valid customerId is required.'),
  body('invoiceNumber').trim().notEmpty().withMessage('invoiceNumber is required.'),
  body('invoiceDate').optional().isISO8601().withMessage('invoiceDate must be a valid ISO8601 date.'),
  body('discount').optional().isFloat({ min: 0 }).withMessage('discount must be non-negative.'),
  body('paidAmount').optional().isFloat({ min: 0 }).withMessage('paidAmount must be non-negative.'),
  body('status').optional().isIn(['draft', 'completed', 'cancelled']).withMessage('Invalid initial sales status.'),
  body('items').isArray({ min: 1 }).withMessage('items array with at least one item is required.'),
  body('items.*.productId').isMongoId().withMessage('Each item requires a valid productId.'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Each item quantity must be at least 1.'),
  body('items.*.unitPrice').isFloat({ min: 0 }).withMessage('Each item unitPrice must be non-negative.'),
  body('items.*.discount').optional().isFloat({ min: 0 }).withMessage('Item discount must be non-negative.'),
  body('items.*.gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('Item gstRate must be between 0 and 100.'),
  body('items.*.imeiIds').optional().isArray().withMessage('imeiIds must be an array.'),
  body('items.*.imeiIds.*').optional().isMongoId().withMessage('Each imeiId must be a valid MongoDB ObjectId.')
];

const updateSalesValidator = [
  ...salesIdParamValidator,
  body('customerId').optional().isMongoId().withMessage('Valid customerId is required.'),
  body('invoiceNumber').optional().trim().notEmpty().withMessage('invoiceNumber cannot be empty.'),
  body('invoiceDate').optional().isISO8601().withMessage('invoiceDate must be a valid ISO8601 date.'),
  body('discount').optional().isFloat({ min: 0 }).withMessage('discount must be non-negative.'),
  body('paidAmount').optional().isFloat({ min: 0 }).withMessage('paidAmount must be non-negative.'),
  body('status').optional().isIn(['draft', 'completed']).withMessage('Draft sale status can only be draft or completed.'),
  body('items').optional().isArray({ min: 1 }).withMessage('items array must contain at least one item.'),
  body('items.*.productId').optional().isMongoId().withMessage('Each item requires a valid productId.'),
  body('items.*.quantity').optional().isInt({ min: 1 }).withMessage('Each item quantity must be at least 1.'),
  body('items.*.unitPrice').optional().isFloat({ min: 0 }).withMessage('Each item unitPrice must be non-negative.'),
  body('items.*.discount').optional().isFloat({ min: 0 }).withMessage('Item discount must be non-negative.'),
  body('items.*.gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('Item gstRate must be between 0 and 100.'),
  body('items.*.imeiIds').optional().isArray().withMessage('imeiIds must be an array.'),
  body('items.*.imeiIds.*').optional().isMongoId().withMessage('Each imeiId must be a valid MongoDB ObjectId.')
];

module.exports = {
  salesIdParamValidator,
  createSalesValidator,
  updateSalesValidator
};
