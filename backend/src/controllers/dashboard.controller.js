const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');
const dashboardService = require('../services/dashboard.service');

const getDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getDashboardSummary(req.tenantId);
  return sendSuccess(res, {
    message: 'Dashboard summary retrieved.',
    data
  });
});

module.exports = {
  getDashboard
};
