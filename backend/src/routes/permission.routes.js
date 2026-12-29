const express = require('express');
const permissionController = require('../controllers/permission.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('permission', 'read'), permissionController.listPermissions);

module.exports = router;
