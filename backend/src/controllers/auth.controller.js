const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');
const authService = require('../services/auth.service');

const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    ...req.body,
    forbiddenRole: 'Super Admin'
  });
  return sendSuccess(res, {
    message: 'Login successful.',
    data: result
  });
});

const superAdminLogin = asyncHandler(async (req, res) => {
  const result = await authService.login({
    ...req.body,
    requiredRole: 'Super Admin'
  });
  return sendSuccess(res, {
    message: 'Super Admin login successful.',
    data: result
  });
});

const getMe = asyncHandler(async (req, res) => {
  const profile = await authService.getCurrentUserContext(req.user.id);
  return sendSuccess(res, {
    message: 'Authenticated user retrieved.',
    data: profile
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const profile = await authService.updateOwnProfile(req.user.id, req.tenantId, req.body);
  return sendSuccess(res, {
    message: 'Profile updated successfully.',
    data: profile
  });
});

module.exports = {
  login,
  superAdminLogin,
  getMe,
  updateProfile
};
