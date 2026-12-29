const express = require('express');
const authController = require('../controllers/auth.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const { loginValidator } = require('../validators/auth.validator');

const router = express.Router();

router.post('/login', loginValidator, validateRequest, authController.login);
router.get('/me', authenticate, enforceTenantContext, authController.getMe);

module.exports = router;
