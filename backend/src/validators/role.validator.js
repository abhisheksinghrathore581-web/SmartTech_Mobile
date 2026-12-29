const { body, param } = require('express-validator');

const roleIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Role ID is required.')
];

const createRoleValidator = [
  body('name').trim().notEmpty().withMessage('Role name is required.'),
  body('description').optional().trim().isString(),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
  body('permissionIds').optional().isArray().withMessage('permissionIds must be an array.'),
  body('permissionIds.*').optional().isMongoId().withMessage('Each permissionId must be a valid MongoDB ObjectId.')
];

const updateRoleValidator = [
  ...roleIdParamValidator,
  body('name').optional().trim().notEmpty().withMessage('Role name cannot be empty.'),
  body('description').optional().trim().isString(),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
  body('permissionIds').optional().isArray().withMessage('permissionIds must be an array.'),
  body('permissionIds.*').optional().isMongoId().withMessage('Each permissionId must be a valid MongoDB ObjectId.')
];

const assignPermissionsValidator = [
  ...roleIdParamValidator,
  body('permissionIds').isArray().withMessage('permissionIds array is required.'),
  body('permissionIds.*').isMongoId().withMessage('Each permissionId must be a valid MongoDB ObjectId.')
];

module.exports = {
  roleIdParamValidator,
  createRoleValidator,
  updateRoleValidator,
  assignPermissionsValidator
};
