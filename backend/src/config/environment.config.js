const path = require('path');
const dotenv = require('dotenv');

// Load backend/.env before reading process.env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEFAULT_CORS_ORIGIN = 'https://smart-tech-mobile.vercel.app';

function normalizeCorsOrigin(rawCors) {
  const raw = rawCors ? String(rawCors).trim() : '';
  if (!raw) return DEFAULT_CORS_ORIGIN;
  if (raw === '*') return '*';

  const cleaned = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return cleaned.length > 0 ? cleaned.join(',') : DEFAULT_CORS_ORIGIN;
}

/**
 * Validate required environment configuration and return frozen config object.
 * Fails fast with a clear error message without leaking sensitive secret values.
 */
function loadEnvironmentConfig() {
  const errors = [];

  const nodeEnv = process.env.NODE_ENV ? process.env.NODE_ENV.trim() : 'development';
  const rawPort = process.env.PORT !== undefined ? String(process.env.PORT).trim() : '';
  const mongoUri = process.env.MONGO_URI ? process.env.MONGO_URI.trim() : '';
  const jwtSecret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';
  const jwtExpiresIn = process.env.JWT_EXPIRES_IN ? process.env.JWT_EXPIRES_IN.trim() : '1d';

  if (!mongoUri) {
    errors.push('MONGO_URI is required.');
  }

  if (!jwtSecret) {
    errors.push('JWT_SECRET is required.');
  } else if (jwtSecret === 'replace_with_a_secure_random_secret') {
    errors.push('JWT_SECRET must be replaced with a secure random value.');
  }

  let port = Number(rawPort);
  if (!rawPort || !Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be a valid integer between 1 and 65535.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);
  }

  return Object.freeze({
    nodeEnv,
    isDevelopment: nodeEnv === 'development',
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    port,
    mongoUri,
    jwtSecret,
    jwtExpiresIn,
    corsOrigin: normalizeCorsOrigin(process.env.CORS_ORIGIN)
  });
}

module.exports = loadEnvironmentConfig();
