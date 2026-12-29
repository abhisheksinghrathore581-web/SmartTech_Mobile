const express = require('express');
const stockMovementController = require('../controllers/stockMovement.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('stock_movement', 'read'), stockMovementController.listStockMovements);

module.exports = router;
