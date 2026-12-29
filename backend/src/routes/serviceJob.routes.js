const express = require('express');
const serviceJobController = require('../controllers/serviceJob.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  serviceJobIdParamValidator,
  createServiceJobValidator,
  updateServiceJobValidator
} = require('../validators/serviceJob.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('service_job', 'read'), serviceJobController.listServiceJobs);
router.get('/:id', authorize('service_job', 'read'), serviceJobIdParamValidator, validateRequest, serviceJobController.getServiceJob);
router.post('/', authorize('service_job', 'create'), createServiceJobValidator, validateRequest, serviceJobController.createServiceJob);
router.put('/:id', authorize('service_job', 'update'), updateServiceJobValidator, validateRequest, serviceJobController.updateServiceJob);
router.delete('/:id', authorize('service_job', 'delete'), serviceJobIdParamValidator, validateRequest, serviceJobController.deleteServiceJob);

module.exports = router;
