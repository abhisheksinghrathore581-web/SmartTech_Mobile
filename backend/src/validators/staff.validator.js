const { body, param } = require('express-validator');

const staffIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Staff ID is required.')
];

const createStaffValidator = [
  body('userId').optional({ nullable: true }).isMongoId().withMessage('userId must be a valid MongoDB ObjectId.'),
  body('name').trim().notEmpty().withMessage('Staff name is required.'),
  body('phone').trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('designation').trim().notEmpty().withMessage('Designation is required.'),
  body('joiningDate').isISO8601().withMessage('Valid joiningDate is required.'),
  body('salary').isFloat({ min: 0 }).withMessage('Salary must be a non-negative number.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.')
];

const updateStaffValidator = [
  ...staffIdParamValidator,
  body('userId').optional({ nullable: true }).isMongoId().withMessage('userId must be a valid MongoDB ObjectId.'),
  body('name').optional().trim().notEmpty().withMessage('Staff name cannot be empty.'),
  body('phone').optional().trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
  body('designation').optional().trim().notEmpty().withMessage('Designation cannot be empty.'),
  body('joiningDate').optional().isISO8601().withMessage('Valid joiningDate is required.'),
  body('salary').optional().isFloat({ min: 0 }).withMessage('Salary must be a non-negative number.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.')
];

module.exports = {
  staffIdParamValidator,
  createStaffValidator,
  updateStaffValidator
};
