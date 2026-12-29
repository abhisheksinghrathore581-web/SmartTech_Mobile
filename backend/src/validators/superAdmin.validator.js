const { body, param } = require('express-validator');

const tenantIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Tenant ID is required.')
];

const createTenantValidator = [
  body('businessName').trim().notEmpty().withMessage('Business name is required.'),
  body('ownerName').trim().notEmpty().withMessage('Owner name is required.'),
  body('email').trim().isEmail().withMessage('Valid store email is required.').normalizeEmail(),
  body('phone').trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('status').optional().isIn(['active', 'inactive', 'suspended']).withMessage('Invalid tenant status.'),
  body('adminEmail').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid admin email is required.').normalizeEmail(),
  body('adminPassword').optional({ checkFalsy: true }).isString().isLength({ min: 6 }).withMessage('Admin password must be at least 6 characters.')
];

const updateTenantValidator = [
  ...tenantIdParamValidator,
  body('businessName').optional().trim().notEmpty().withMessage('Business name cannot be empty.'),
  body('ownerName').optional().trim().notEmpty().withMessage('Owner name cannot be empty.'),
  body('email').optional().trim().isEmail().withMessage('Valid email is required.').normalizeEmail(),
  body('phone').optional().trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('status').optional().isIn(['active', 'inactive', 'suspended']).withMessage('Invalid tenant status.')
];

const updateTenantStatusValidator = [
  ...tenantIdParamValidator,
  body('status').isIn(['active', 'inactive', 'suspended']).withMessage('Status must be active, inactive, or suspended.')
];

const updateTenantRolePermissionsValidator = [
  ...tenantIdParamValidator,
  param('roleId').isMongoId().withMessage('Valid Role ID is required.'),
  body('permissionIds').isArray().withMessage('permissionIds array is required.'),
  body('permissionIds.*').optional().isMongoId().withMessage('Each permissionId must be a valid MongoDB ObjectId.')
];

module.exports = {
  tenantIdParamValidator,
  createTenantValidator,
  updateTenantValidator,
  updateTenantStatusValidator,
  updateTenantRolePermissionsValidator
};
