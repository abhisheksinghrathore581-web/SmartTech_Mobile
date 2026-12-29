const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const inventoryService = require('../services/inventory.service');

const listStockAdjustments = asyncHandler(async (req, res) => {
  const result = await inventoryService.listStockAdjustments(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Stock adjustments retrieved.', data: result.items, meta: result.meta });
});

const getStockAdjustment = asyncHandler(async (req, res) => {
  const adj = await inventoryService.getStockAdjustmentById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Stock adjustment retrieved.', data: adj });
});

const createStockAdjustment = asyncHandler(async (req, res) => {
  const adj = await inventoryService.createStockAdjustment(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Stock adjustment created successfully.', adj);
});

module.exports = {
  listStockAdjustments,
  getStockAdjustment,
  createStockAdjustment
};
