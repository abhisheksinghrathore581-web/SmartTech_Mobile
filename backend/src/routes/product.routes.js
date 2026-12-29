const express = require('express');
const productController = require('../controllers/product.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  productIdParamValidator,
  createProductValidator,
  updateProductValidator
} = require('../validators/product.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('product', 'read'), productController.listProducts);
router.get('/:id', authorize('product', 'read'), productIdParamValidator, validateRequest, productController.getProduct);
router.post('/', authorize('product', 'create'), createProductValidator, validateRequest, productController.createProduct);
router.put('/:id', authorize('product', 'update'), updateProductValidator, validateRequest, productController.updateProduct);
router.delete('/:id', authorize('product', 'delete'), productIdParamValidator, validateRequest, productController.deleteProduct);

module.exports = router;
