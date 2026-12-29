const { body } = require('express-validator');

const sanitizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

const loginValidator = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required.')
    .isEmail()
    .withMessage('Valid email address is required.')
    .customSanitizer(sanitizeEmail),
  body('password')
    .isString()
    .notEmpty()
    .withMessage('Password is required.')
];

const updateProfileValidator = [
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Valid email address is required.')
    .customSanitizer(sanitizeEmail),
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Name cannot be empty.'),
  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^\d{10}$/)
    .withMessage('Phone number must be exactly 10 digits.'),
  body('currentPassword')
    .optional({ checkFalsy: true })
    .isString()
    .notEmpty()
    .withMessage('Current password cannot be empty.'),
  body('newPassword')
    .optional({ checkFalsy: true })
    .isString()
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters.')
];

module.exports = {
  loginValidator,
  updateProfileValidator
};
