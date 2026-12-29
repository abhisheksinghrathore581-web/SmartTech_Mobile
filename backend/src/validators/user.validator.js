const { body, param } = require('express-validator');

const sanitizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

const userIdParamValidator = [
  param('id').isMongoId().withMessage('Valid User ID is required.')
];

const createUserValidator = [
  body('roleId').isMongoId().withMessage('Valid roleId is required.'),
  body('email').trim().isEmail().withMessage('Valid email address is required.').customSanitizer(sanitizeEmail),
  body('password').isString().isLength({ min: 6 }).withMessage('Password must be at least 6 characters.'),
  body('status').optional().isIn(['active', 'inactive', 'locked']).withMessage('Invalid user status.')
];

const updateUserValidator = [
  ...userIdParamValidator,
  body('roleId').optional().isMongoId().withMessage('Valid roleId is required.'),
  body('email').optional().trim().isEmail().withMessage('Valid email address is required.').customSanitizer(sanitizeEmail),
  body('password').optional().isString().isLength({ min: 6 }).withMessage('Password must be at least 6 characters.'),
  body('status').optional().isIn(['active', 'inactive', 'locked']).withMessage('Invalid user status.')
];

module.exports = {
  userIdParamValidator,
  createUserValidator,
  updateUserValidator
};
