const { body, param } = require('express-validator');

const CATEGORY_TYPES = ['smartphone', 'tablet', 'feature_phone', 'accessory', 'spare_part', 'wearable', 'other'];

const categoryIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Category ID is required.')
];

const createCategoryValidator = [
  body('name').trim().notEmpty().withMessage('Category name is required.'),
  body('type').optional().isIn(CATEGORY_TYPES).withMessage('Invalid category type.'),
  body('defaultHsn').optional().trim().isString(),
  body('defaultGst').optional().isFloat({ min: 0, max: 100 }).withMessage('defaultGst must be between 0 and 100.'),
  body('trackImei').optional().isBoolean().withMessage('trackImei must be a boolean.')
];

const updateCategoryValidator = [
  ...categoryIdParamValidator,
  body('name').optional().trim().notEmpty().withMessage('Category name cannot be empty.'),
  body('type').optional().isIn(CATEGORY_TYPES).withMessage('Invalid category type.'),
  body('defaultHsn').optional().trim().isString(),
  body('defaultGst').optional().isFloat({ min: 0, max: 100 }).withMessage('defaultGst must be between 0 and 100.'),
  body('trackImei').optional().isBoolean().withMessage('trackImei must be a boolean.')
];

module.exports = {
  categoryIdParamValidator,
  createCategoryValidator,
  updateCategoryValidator
};
