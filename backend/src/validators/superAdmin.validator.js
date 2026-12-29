const { body, param } = require('express-validator');

const sanitizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

const tenantIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Tenant ID is required.')
];

const createTenantValidator = [
  body('businessName').trim().notEmpty().withMessage('Business name is required.'),
  body('ownerName').trim().notEmpty().withMessage('Owner name is required.'),
  body('email').trim().isEmail().withMessage('Valid store email is required.').customSanitizer(sanitizeEmail),
  body('phone').trim().matches(/^\d{10}$/).withMessage('Phone number must be exactly 10 digits.'),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('status').optional().isIn(['active', 'inactive', 'suspended']).withMessage('Invalid tenant status.'),
  body('adminEmail')
    .optional({ checkFalsy: true })
    .trim()
    .isEmail()
    .withMessage('Valid admin email is required.')
    .customSanitizer(sanitizeEmail),
  body('adminPassword')
    .optional({ checkFalsy: true })
    .isString()
    .isLength({ min: 6 })
    .withMessage('Admin password must be at least 6 characters.'),
  body('adminEmail').custom((value, { req }) => {
    const hasEmail = Boolean(String(value || '').trim());
    const hasPassword = Boolean(String(req.body?.adminPassword || ''));
    if (hasPassword && !hasEmail) {
      throw new Error('Admin login email is required when setting an admin password.');
    }
    return true;
  }),
  body('adminPassword').custom((value, { req }) => {
    const hasEmail = Boolean(String(req.body?.adminEmail || '').trim());
    const hasPassword = Boolean(String(value || ''));
    if (hasEmail && !hasPassword) {
      throw new Error('Admin password (min 6 chars) is required when creating an initial owner login.');
    }
    return true;
  })
];

const updateTenantValidator = [
  ...tenantIdParamValidator,
  body('businessName').optional().trim().notEmpty().withMessage('Business name cannot be empty.'),
  body('ownerName').optional().trim().notEmpty().withMessage('Owner name cannot be empty.'),
  body('email').optional().trim().isEmail().withMessage('Valid email is required.').customSanitizer(sanitizeEmail),
  body('phone').optional().trim().matches(/^\d{10}$/).withMessage('Phone number must be exactly 10 digits.'),
  body('gstin').optional().trim().isString(),
  body('address').optional().trim().isString(),
  body('state').optional().trim().isString(),
  body('status').optional().isIn(['active', 'inactive', 'suspended']).withMessage('Invalid tenant status.'),
  body('adminEmail')
    .optional({ checkFalsy: true })
    .trim()
    .isEmail()
    .withMessage('Valid admin login email is required.')
    .customSanitizer(sanitizeEmail),
  body('adminPassword')
    .optional({ checkFalsy: true })
    .isString()
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters.')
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

const VALID_ERP_MODULES = [
  'dashboard',
  'master_data',
  'purchases',
  'inventory',
  'sales',
  'warranty',
  'accounts',
  'reports',
  'staff',
  'settings'
];

const updateTenantModulesValidator = [
  ...tenantIdParamValidator,
  body('enabledModules').isArray().withMessage('enabledModules array is required.'),
  body('enabledModules.*').isIn(VALID_ERP_MODULES).withMessage('Invalid ERP module key.')
];

module.exports = {
  tenantIdParamValidator,
  createTenantValidator,
  updateTenantValidator,
  updateTenantStatusValidator,
  updateTenantRolePermissionsValidator,
  updateTenantModulesValidator
};
