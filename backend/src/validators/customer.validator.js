const { body, param } = require('express-validator');

const customerIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Customer ID is required.')
];

const createCustomerValidator = [
  body('name').trim().notEmpty().withMessage('Customer name is required.'),
  body('phone').trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid email is required.').normalizeEmail(),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('customerType').optional().isIn(['retail', 'wholesale', 'b2b', 'walkin']).withMessage('Invalid customer type.'),
  body('openingBalance').optional().isFloat().withMessage('openingBalance must be a number.')
];

const updateCustomerValidator = [
  ...customerIdParamValidator,
  body('name').optional().trim().notEmpty().withMessage('Customer name cannot be empty.'),
  body('phone').optional().trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid email is required.').normalizeEmail(),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('customerType').optional().isIn(['retail', 'wholesale', 'b2b', 'walkin']).withMessage('Invalid customer type.'),
  body('openingBalance').optional().isFloat().withMessage('openingBalance must be a number.')
];

module.exports = {
  customerIdParamValidator,
  createCustomerValidator,
  updateCustomerValidator
};
