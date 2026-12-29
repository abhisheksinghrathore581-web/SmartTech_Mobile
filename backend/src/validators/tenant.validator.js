const { body } = require('express-validator');

const updateTenantValidator = [
  body('businessName').optional().trim().notEmpty().withMessage('Business name cannot be empty.'),
  body('ownerName').optional().trim().notEmpty().withMessage('Owner name cannot be empty.'),
  body('email').optional().trim().isEmail().withMessage('Valid email address is required.').normalizeEmail(),
  body('phone').optional().trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('status').optional().isIn(['active', 'inactive', 'suspended']).withMessage('Invalid tenant status.')
];

module.exports = {
  updateTenantValidator
};
