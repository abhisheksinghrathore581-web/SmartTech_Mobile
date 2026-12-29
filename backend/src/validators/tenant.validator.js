const { body } = require('express-validator');

const sanitizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

const updateTenantValidator = [
  body('businessName').optional().trim().notEmpty().withMessage('Business name cannot be empty.'),
  body('ownerName').optional().trim().notEmpty().withMessage('Owner name cannot be empty.'),
  body('email').optional().trim().isEmail().withMessage('Valid email address is required.').customSanitizer(sanitizeEmail),
  body('phone').optional().trim().matches(/^\d{10}$/).withMessage('Phone number must be exactly 10 digits.'),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('status').optional().isIn(['active', 'inactive', 'suspended']).withMessage('Invalid tenant status.')
];

module.exports = {
  updateTenantValidator
};
