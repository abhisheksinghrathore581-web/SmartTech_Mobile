const express = require('express');
const staffController = require('../controllers/staff.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  staffIdParamValidator,
  createStaffValidator,
  updateStaffValidator
} = require('../validators/staff.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('staff', 'read'), staffController.listStaff);
router.get('/:id', authorize('staff', 'read'), staffIdParamValidator, validateRequest, staffController.getStaffById);
router.post('/', authorize('staff', 'create'), createStaffValidator, validateRequest, staffController.createStaff);
router.put('/:id', authorize('staff', 'update'), updateStaffValidator, validateRequest, staffController.updateStaff);
router.delete('/:id', authorize('staff', 'delete'), staffIdParamValidator, validateRequest, staffController.deleteStaff);

module.exports = router;
