const env = require('./environment.config');
const { ApiError } = require('../utils/apiResponse.util');

const allowAllOrigins = env.corsOrigin === '*';
const allowedOrigins = allowAllOrigins
  ? []
  : env.corsOrigin
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean);

function isOriginAllowed(origin) {
  if (allowAllOrigins) return true;
  if (!origin) return false;
  const normalized = String(origin).trim().replace(/\/+$/, '');
  return allowedOrigins.includes(normalized);
}

module.exports = {
  appName: 'SmartTech Mobile ERP API',
  apiPrefix: '/api',
  jsonLimit: '1mb',
  allowAllOrigins,
  allowedOrigins,
  isOriginAllowed,
  corsOptions: {
    origin(requestOrigin, callback) {
      if (allowAllOrigins) {
        return callback(null, true);
      }
      if (!requestOrigin) {
        // Allow originless pre-CORS checks to be evaluated by request guard / health monitor
        return callback(null, false);
      }
      if (isOriginAllowed(requestOrigin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, `Origin "${requestOrigin}" is not allowed.`));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204
  },
  pagination: {
    defaultPage: 1,
    defaultLimit: 20,
    maxLimit: 100
  }
};
