const { body, param } = require('express-validator');

const productIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Product ID is required.')
];

const createProductValidator = [
  body('brandId').isMongoId().withMessage('Valid brandId is required.'),
  body('categoryId').isMongoId().withMessage('Valid categoryId is required.'),
  body('sku').trim().notEmpty().withMessage('SKU is required.'),
  body('name').trim().notEmpty().withMessage('Product name is required.'),
  body('variant').optional().trim().isString(),
  body('hsn').optional().trim().isString(),
  body('gstRate').isFloat({ min: 0, max: 100 }).withMessage('gstRate must be between 0 and 100.'),
  body('mrp').isFloat({ min: 0 }).withMessage('MRP must be a non-negative number.'),
  body('purchasePrice').isFloat({ min: 0 }).withMessage('purchasePrice must be a non-negative number.'),
  body('sellingPrice').isFloat({ min: 0 }).withMessage('sellingPrice must be a non-negative number.'),
  body('reorderLevel').optional().isInt({ min: 0 }).withMessage('reorderLevel must be a non-negative integer.'),
  body('currentStock').optional().isInt({ min: 0 }).withMessage('currentStock must be a non-negative integer.'),
  body('warrantyMonths').optional().isInt({ min: 0 }).withMessage('warrantyMonths must be a non-negative integer.'),
  body('trackImei').optional().isBoolean().withMessage('trackImei must be a boolean.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.')
];

const updateProductValidator = [
  ...productIdParamValidator,
  body('brandId').optional().isMongoId().withMessage('Valid brandId is required.'),
  body('categoryId').optional().isMongoId().withMessage('Valid categoryId is required.'),
  body('sku').optional().trim().notEmpty().withMessage('SKU cannot be empty.'),
  body('name').optional().trim().notEmpty().withMessage('Product name cannot be empty.'),
  body('variant').optional().trim().isString(),
  body('hsn').optional().trim().isString(),
  body('gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('gstRate must be between 0 and 100.'),
  body('mrp').optional().isFloat({ min: 0 }).withMessage('MRP must be a non-negative number.'),
  body('purchasePrice').optional().isFloat({ min: 0 }).withMessage('purchasePrice must be a non-negative number.'),
  body('sellingPrice').optional().isFloat({ min: 0 }).withMessage('sellingPrice must be a non-negative number.'),
  body('reorderLevel').optional().isInt({ min: 0 }).withMessage('reorderLevel must be a non-negative integer.'),
  body('warrantyMonths').optional().isInt({ min: 0 }).withMessage('warrantyMonths must be a non-negative integer.'),
  body('trackImei').optional().isBoolean().withMessage('trackImei must be a boolean.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.')
];

module.exports = {
  productIdParamValidator,
  createProductValidator,
  updateProductValidator
};
