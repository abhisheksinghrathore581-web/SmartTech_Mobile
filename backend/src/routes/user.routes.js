const express = require('express');
const userController = require('../controllers/user.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  userIdParamValidator,
  createUserValidator,
  updateUserValidator
} = require('../validators/user.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('user', 'read'), userController.listUsers);
router.get('/:id', authorize('user', 'read'), userIdParamValidator, validateRequest, userController.getUser);
router.post('/', authorize('user', 'create'), createUserValidator, validateRequest, userController.createUser);
router.put('/:id', authorize('user', 'update'), updateUserValidator, validateRequest, userController.updateUser);
router.delete('/:id', authorize('user', 'delete'), userIdParamValidator, validateRequest, userController.deleteUser);

module.exports = router;
