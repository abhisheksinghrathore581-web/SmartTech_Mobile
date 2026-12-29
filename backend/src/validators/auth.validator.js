const { body } = require('express-validator');

const loginValidator = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required.')
    .isEmail()
    .withMessage('Valid email address is required.')
    .normalizeEmail(),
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
    .normalizeEmail(),
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Name cannot be empty.'),
  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ min: 7, max: 20 })
    .withMessage('Valid phone number is required.'),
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
