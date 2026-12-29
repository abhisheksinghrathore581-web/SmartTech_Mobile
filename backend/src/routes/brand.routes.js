const express = require('express');
const brandController = require('../controllers/brand.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  brandIdParamValidator,
  createBrandValidator,
  updateBrandValidator
} = require('../validators/brand.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('brand', 'read'), brandController.listBrands);
router.get('/:id', authorize('brand', 'read'), brandIdParamValidator, validateRequest, brandController.getBrand);
router.post('/', authorize('brand', 'create'), createBrandValidator, validateRequest, brandController.createBrand);
router.put('/:id', authorize('brand', 'update'), updateBrandValidator, validateRequest, brandController.updateBrand);
router.delete('/:id', authorize('brand', 'delete'), brandIdParamValidator, validateRequest, brandController.deleteBrand);

module.exports = router;
