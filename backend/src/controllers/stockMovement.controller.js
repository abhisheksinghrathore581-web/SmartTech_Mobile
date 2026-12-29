const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');
const inventoryService = require('../services/inventory.service');

const listStockMovements = asyncHandler(async (req, res) => {
  const result = await inventoryService.listStockMovements(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Stock movements retrieved.', data: result.items, meta: result.meta });
});

module.exports = {
  listStockMovements
};
