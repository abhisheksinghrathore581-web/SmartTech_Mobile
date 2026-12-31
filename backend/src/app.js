const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');

const env = require('./config/environment.config');
const appConfig = require('./config/app.config');
const { ApiError, sendSuccess } = require('./utils/apiResponse.util');
const notFoundHandler = require('./middlewares/notFound.middleware');
const errorHandler = require('./middlewares/error.middleware');

const authRoutes = require('./routes/auth.routes');
const superAdminRoutes = require('./routes/superAdmin.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const tenantRoutes = require('./routes/tenant.routes');
const tenantSettingRoutes = require('./routes/tenantSetting.routes');
const roleRoutes = require('./routes/role.routes');
const permissionRoutes = require('./routes/permission.routes');
const userRoutes = require('./routes/user.routes');
const staffRoutes = require('./routes/staff.routes');
const brandRoutes = require('./routes/brand.routes');
const categoryRoutes = require('./routes/category.routes');
const productRoutes = require('./routes/product.routes');
const customerRoutes = require('./routes/customer.routes');
const supplierRoutes = require('./routes/supplier.routes');
const purchaseRoutes = require('./routes/purchase.routes');
const purchaseReturnRoutes = require('./routes/purchaseReturn.routes');
const imeiRoutes = require('./routes/imei.routes');
const stockAdjustmentRoutes = require('./routes/stockAdjustment.routes');
const stockMovementRoutes = require('./routes/stockMovement.routes');
const salesRoutes = require('./routes/sales.routes');
const salesReturnRoutes = require('./routes/salesReturn.routes');
const paymentRoutes = require('./routes/payment.routes');
const paymentAllocationRoutes = require('./routes/paymentAllocation.routes');
const expenseRoutes = require('./routes/expense.routes');
const serviceJobRoutes = require('./routes/serviceJob.routes');
const auditLogRoutes = require('./routes/auditLog.routes');

const app = express();

app.use(helmet());
app.use(cors(appConfig.corsOptions));
app.options('*', cors(appConfig.corsOptions));
app.use((req, _res, next) => {
  if (appConfig.allowAllOrigins) {
    return next();
  }

  // Keep platform health probes working when no Origin header is sent
  if (req.path === `${appConfig.apiPrefix}/health` && !req.headers.origin) {
    return next();
  }

  const originHeader = req.headers.origin;
  if (originHeader) {
    return appConfig.isOriginAllowed(originHeader)
      ? next()
      : next(new ApiError(403, 'Access denied. Requests are only accepted from the deployed frontend.'));
  }

  const refererHeader = req.headers.referer;
  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (appConfig.isOriginAllowed(refererOrigin)) {
        return next();
      }
    } catch {
      // invalid referer falls through to 403
    }
  }

  return next(new ApiError(403, 'Access denied. Requests are only accepted from the deployed frontend.'));
});
app.use(express.json({ limit: appConfig.jsonLimit }));
app.use(express.urlencoded({ extended: true, limit: appConfig.jsonLimit }));

if (env.isDevelopment) {
  app.use(morgan('dev'));
}

app.get(`${appConfig.apiPrefix}/health`, (_req, res) => {
  const readyStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return sendSuccess(res, {
    message: 'SmartTech Mobile ERP API is healthy.',
    data: {
      service: appConfig.appName,
      environment: env.nodeEnv,
      databaseStatus: readyStates[mongoose.connection.readyState] || 'unknown',
      uptimeSeconds: Math.floor(process.uptime())
    }
  });
});

app.use(`${appConfig.apiPrefix}/auth`, authRoutes);
app.use(`${appConfig.apiPrefix}/sa`, superAdminRoutes);
app.use(`${appConfig.apiPrefix}/dashboard`, dashboardRoutes);
app.use(`${appConfig.apiPrefix}/tenant`, tenantRoutes);
app.use(`${appConfig.apiPrefix}/tenant-settings`, tenantSettingRoutes);
app.use(`${appConfig.apiPrefix}/roles`, roleRoutes);
app.use(`${appConfig.apiPrefix}/permissions`, permissionRoutes);
app.use(`${appConfig.apiPrefix}/users`, userRoutes);
app.use(`${appConfig.apiPrefix}/staff`, staffRoutes);
app.use(`${appConfig.apiPrefix}/brands`, brandRoutes);
app.use(`${appConfig.apiPrefix}/categories`, categoryRoutes);
app.use(`${appConfig.apiPrefix}/products`, productRoutes);
app.use(`${appConfig.apiPrefix}/customers`, customerRoutes);
app.use(`${appConfig.apiPrefix}/suppliers`, supplierRoutes);
app.use(`${appConfig.apiPrefix}/purchases`, purchaseRoutes);
app.use(`${appConfig.apiPrefix}/purchase-returns`, purchaseReturnRoutes);
app.use(`${appConfig.apiPrefix}/imeis`, imeiRoutes);
app.use(`${appConfig.apiPrefix}/stock-adjustments`, stockAdjustmentRoutes);
app.use(`${appConfig.apiPrefix}/stock-movements`, stockMovementRoutes);
app.use(`${appConfig.apiPrefix}/sales`, salesRoutes);
app.use(`${appConfig.apiPrefix}/sales-returns`, salesReturnRoutes);
app.use(`${appConfig.apiPrefix}/payments`, paymentRoutes);
app.use(`${appConfig.apiPrefix}/payment-allocations`, paymentAllocationRoutes);
app.use(`${appConfig.apiPrefix}/expenses`, expenseRoutes);
app.use(`${appConfig.apiPrefix}/service-jobs`, serviceJobRoutes);
app.use(`${appConfig.apiPrefix}/audit-logs`, auditLogRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
