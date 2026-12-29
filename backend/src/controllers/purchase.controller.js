const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const purchaseService = require('../services/purchase.service');

const listPurchases = asyncHandler(async (req, res) => {
  const result = await purchaseService.listPurchases(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Purchases retrieved.', data: result.items, meta: result.meta });
});

const getPurchase = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.getPurchaseById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Purchase retrieved.', data: purchase });
});

const createPurchase = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.createPurchase(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Purchase created successfully.', purchase);
});

const updatePurchase = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.updatePurchase(req.tenantId, req.user._id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Purchase updated successfully.', data: purchase });
});

const cancelPurchase = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.cancelPurchase(req.tenantId, req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Purchase cancelled successfully.', data: purchase });
});

module.exports = {
  listPurchases,
  getPurchase,
  createPurchase,
  updatePurchase,
  cancelPurchase
};
