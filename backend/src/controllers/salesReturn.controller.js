const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const salesReturnService = require('../services/salesReturn.service');

const listSalesReturns = asyncHandler(async (req, res) => {
  const result = await salesReturnService.listSalesReturns(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Sales returns retrieved.', data: result.items, meta: result.meta });
});

const getSalesReturn = asyncHandler(async (req, res) => {
  const ret = await salesReturnService.getSalesReturnById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Sales return retrieved.', data: ret });
});

const createSalesReturn = asyncHandler(async (req, res) => {
  if (Number(req.body.refundAmount || 0) > 0 && (!req.user.permissions || !req.user.permissions.has('payment:create'))) {
    throw new ApiError(403, 'Insufficient permissions. Required: payment:create.');
  }
  const ret = await salesReturnService.createSalesReturn(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Sales return created successfully.', ret);
});

module.exports = {
  listSalesReturns,
  getSalesReturn,
  createSalesReturn
};
