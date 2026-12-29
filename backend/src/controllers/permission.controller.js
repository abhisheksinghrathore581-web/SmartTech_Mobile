const Permission = require('../models/permission.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');

const listPermissions = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.module) {
    filter.module = String(req.query.module).toLowerCase();
  }

  const permissions = await Permission.find(filter).sort({ module: 1, action: 1 }).lean();
  return sendSuccess(res, {
    message: 'Permissions retrieved.',
    data: permissions
  });
});

module.exports = {
  listPermissions
};
