const express = require('express');
const supplierController = require('../controllers/supplier.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  supplierIdParamValidator,
  createSupplierValidator,
  updateSupplierValidator
} = require('../validators/supplier.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('supplier', 'read'), supplierController.listSuppliers);
router.get('/:id', authorize('supplier', 'read'), supplierIdParamValidator, validateRequest, supplierController.getSupplier);
router.post('/', authorize('supplier', 'create'), createSupplierValidator, validateRequest, supplierController.createSupplier);
router.put('/:id', authorize('supplier', 'update'), updateSupplierValidator, validateRequest, supplierController.updateSupplier);
router.delete('/:id', authorize('supplier', 'delete'), supplierIdParamValidator, validateRequest, supplierController.deleteSupplier);

module.exports = router;
