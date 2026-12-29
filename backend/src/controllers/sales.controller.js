const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const salesService = require('../services/sales.service');

const listSales = asyncHandler(async (req, res) => {
  const result = await salesService.listSales(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Sales retrieved.', data: result.items, meta: result.meta });
});

const getSale = asyncHandler(async (req, res) => {
  const sale = await salesService.getSaleById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Sale retrieved.', data: sale });
});

const createSale = asyncHandler(async (req, res) => {
  const sale = await salesService.createSale(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Sale created successfully.', sale);
});

module.exports = {
  listSales,
  getSale,
  createSale
};
