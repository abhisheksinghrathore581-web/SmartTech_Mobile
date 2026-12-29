const { body, param } = require('express-validator');

const brandIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Brand ID is required.')
];

const createBrandValidator = [
  body('name').trim().notEmpty().withMessage('Brand name is required.'),
  body('origin').optional().trim().isString(),
  body('supportContact').optional().trim().isString(),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.')
];

const updateBrandValidator = [
  ...brandIdParamValidator,
  body('name').optional().trim().notEmpty().withMessage('Brand name cannot be empty.'),
  body('origin').optional().trim().isString(),
  body('supportContact').optional().trim().isString(),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.')
];

module.exports = {
  brandIdParamValidator,
  createBrandValidator,
  updateBrandValidator
};
