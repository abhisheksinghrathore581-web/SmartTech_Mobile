const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const purchaseService = require('../services/purchase.service');

const listPurchaseReturns = asyncHandler(async (req, res) => {
  const result = await purchaseService.listPurchaseReturns(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Purchase returns retrieved.', data: result.items, meta: result.meta });
});

const getPurchaseReturn = asyncHandler(async (req, res) => {
  const ret = await purchaseService.getPurchaseReturnById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Purchase return retrieved.', data: ret });
});

const createPurchaseReturn = asyncHandler(async (req, res) => {
  const ret = await purchaseService.createPurchaseReturn(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Purchase return created successfully.', ret);
});

module.exports = {
  listPurchaseReturns,
  getPurchaseReturn,
  createPurchaseReturn
};
