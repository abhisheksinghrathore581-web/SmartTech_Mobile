const express = require('express');
const customerController = require('../controllers/customer.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  customerIdParamValidator,
  createCustomerValidator,
  updateCustomerValidator
} = require('../validators/customer.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('customer', 'read'), customerController.listCustomers);
router.get('/:id', authorize('customer', 'read'), customerIdParamValidator, validateRequest, customerController.getCustomer);
router.post('/', authorize('customer', 'create'), createCustomerValidator, validateRequest, customerController.createCustomer);
router.put('/:id', authorize('customer', 'update'), updateCustomerValidator, validateRequest, customerController.updateCustomer);
router.delete('/:id', authorize('customer', 'delete'), customerIdParamValidator, validateRequest, customerController.deleteCustomer);

module.exports = router;
