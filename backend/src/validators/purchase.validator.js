const { body, param } = require('express-validator');

const purchaseIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Purchase ID is required.')
];

const createPurchaseValidator = [
  body('supplierId').isMongoId().withMessage('Valid supplierId is required.'),
  body('purchaseNumber').trim().notEmpty().withMessage('purchaseNumber is required.'),
  body('supplierInvoiceNumber').optional().trim().isString(),
  body('purchaseDate').optional().isISO8601().withMessage('purchaseDate must be a valid ISO8601 date.'),
  body('discount').optional().isFloat({ min: 0 }).withMessage('discount must be non-negative.'),
  body('status').optional().isIn(['draft', 'received', 'cancelled']).withMessage('Invalid initial purchase status.'),
  body('items').isArray({ min: 1 }).withMessage('items array with at least one item is required.'),
  body('items.*.productId').isMongoId().withMessage('Each item requires a valid productId.'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Each item quantity must be at least 1.'),
  body('items.*.unitPrice').isFloat({ min: 0 }).withMessage('Each item unitPrice must be non-negative.'),
  body('items.*.discount').optional().isFloat({ min: 0 }).withMessage('Item discount must be non-negative.'),
  body('items.*.gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('Item gstRate must be between 0 and 100.'),
  body('items.*.imeis').optional().isArray().withMessage('imeis must be an array.')
];

const updatePurchaseValidator = [
  ...purchaseIdParamValidator,
  body('supplierId').optional().isMongoId().withMessage('Valid supplierId is required.'),
  body('purchaseNumber').optional().trim().notEmpty().withMessage('purchaseNumber cannot be empty.'),
  body('supplierInvoiceNumber').optional().trim().isString(),
  body('purchaseDate').optional().isISO8601().withMessage('purchaseDate must be a valid ISO8601 date.'),
  body('discount').optional().isFloat({ min: 0 }).withMessage('discount must be non-negative.'),
  body('status').optional().isIn(['draft', 'received']).withMessage('Draft purchase status can only be draft or received.'),
  body('items').optional().isArray({ min: 1 }).withMessage('items array must contain at least one item.'),
  body('items.*.productId').optional().isMongoId().withMessage('Each item requires a valid productId.'),
  body('items.*.quantity').optional().isInt({ min: 1 }).withMessage('Each item quantity must be at least 1.'),
  body('items.*.unitPrice').optional().isFloat({ min: 0 }).withMessage('Each item unitPrice must be non-negative.'),
  body('items.*.discount').optional().isFloat({ min: 0 }).withMessage('Item discount must be non-negative.'),
  body('items.*.gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('Item gstRate must be between 0 and 100.'),
  body('items.*.imeis').optional().isArray().withMessage('imeis must be an array.')
];

module.exports = {
  purchaseIdParamValidator,
  createPurchaseValidator,
  updatePurchaseValidator
};
