const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const userService = require('../services/user.service');

const listUsers = asyncHandler(async (req, res) => {
  const result = await userService.listUsers(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Users retrieved.', data: result.items, meta: result.meta });
});

const getUser = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'User retrieved.', data: user });
});

const createUser = asyncHandler(async (req, res) => {
  const user = await userService.createUser(req.tenantId, req.body);
  return sendCreated(res, 'User created successfully.', user);
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await userService.updateUser(req.tenantId, req.params.id, req.body, req.user._id || req.user.id);
  return sendSuccess(res, { message: 'User updated successfully.', data: user });
});

const deleteUser = asyncHandler(async (req, res) => {
  const result = await userService.deleteUser(req.tenantId, req.params.id, req.user.id);
  return sendSuccess(res, { message: 'User deleted successfully.', data: result });
});

module.exports = {
  listUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser
};
