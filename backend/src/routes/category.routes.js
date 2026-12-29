const express = require('express');
const categoryController = require('../controllers/category.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  categoryIdParamValidator,
  createCategoryValidator,
  updateCategoryValidator
} = require('../validators/category.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('category', 'read'), categoryController.listCategories);
router.get('/:id', authorize('category', 'read'), categoryIdParamValidator, validateRequest, categoryController.getCategory);
router.post('/', authorize('category', 'create'), createCategoryValidator, validateRequest, categoryController.createCategory);
router.put('/:id', authorize('category', 'update'), updateCategoryValidator, validateRequest, categoryController.updateCategory);
router.delete('/:id', authorize('category', 'delete'), categoryIdParamValidator, validateRequest, categoryController.deleteCategory);

module.exports = router;
