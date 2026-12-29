const env = require('./environment.config');

module.exports = {
  appName: 'SmartTech Mobile ERP API',
  apiPrefix: '/api',
  jsonLimit: '1mb',
  corsOptions: {
    origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((o) => o.trim()),
    credentials: true
  },
  pagination: {
    defaultPage: 1,
    defaultLimit: 20,
    maxLimit: 100
  }
};
