const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');
const authService = require('../services/auth.service');

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  return sendSuccess(res, {
    message: 'Login successful.',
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

module.exports = {
  login,
  getMe
};
