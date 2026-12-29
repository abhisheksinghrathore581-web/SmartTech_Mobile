const express = require('express');
const auditLogController = require('../controllers/auditLog.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('audit_log', 'read'), auditLogController.listAuditLogs);

module.exports = router;
