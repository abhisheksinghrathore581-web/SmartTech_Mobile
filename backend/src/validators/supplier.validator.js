const { body, param } = require('express-validator');

const supplierIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Supplier ID is required.')
];

const createSupplierValidator = [
  body('name').trim().notEmpty().withMessage('Supplier name is required.'),
  body('contactPerson').optional().trim().isString(),
  body('phone').trim().matches(/^\d{10}$/).withMessage('Phone number must be exactly 10 digits.'),
  body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid email is required.').normalizeEmail(),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('openingBalance').optional().isFloat().withMessage('openingBalance must be a number.'),
  body('paymentTerms').optional().trim().isString()
];

const updateSupplierValidator = [
  ...supplierIdParamValidator,
  body('name').optional().trim().notEmpty().withMessage('Supplier name cannot be empty.'),
  body('contactPerson').optional().trim().isString(),
  body('phone').optional().trim().matches(/^\d{10}$/).withMessage('Phone number must be exactly 10 digits.'),
  body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid email is required.').normalizeEmail(),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('openingBalance').optional().isFloat().withMessage('openingBalance must be a number.'),
  body('paymentTerms').optional().trim().isString()
];

module.exports = {
  supplierIdParamValidator,
  createSupplierValidator,
  updateSupplierValidator
};
