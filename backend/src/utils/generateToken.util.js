const jwt = require('jsonwebtoken');
const env = require('../config/environment.config');

/**
 * Sign a JWT access token for an authenticated user.
 * @param {object} payload
 * @param {string} payload.userId
 * @param {string} payload.tenantId
 * @param {string} payload.roleId
 * @returns {string}
 */
function generateAccessToken(payload) {
  return jwt.sign(
    {
      sub: String(payload.userId),
      tenantId: payload.tenantId ? String(payload.tenantId) : null,
      roleId: String(payload.roleId)
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

/**
 * Verify and decode a JWT access token.
 * @param {string} token
 * @returns {object}
 */
function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

module.exports = {
  generateAccessToken,
  verifyAccessToken
};
