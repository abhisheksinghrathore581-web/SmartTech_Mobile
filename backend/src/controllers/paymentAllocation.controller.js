const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const paymentService = require('../services/payment.service');

const listPaymentAllocations = asyncHandler(async (req, res) => {
  const result = await paymentService.listPaymentAllocations(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Payment allocations retrieved.', data: result.items, meta: result.meta });
});

const createPaymentAllocation = asyncHandler(async (req, res) => {
  const allocation = await paymentService.allocatePayment(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Payment allocated successfully.', allocation);
});

const deletePaymentAllocation = asyncHandler(async (req, res) => {
  const result = await paymentService.deletePaymentAllocation(req.tenantId, req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Payment allocation removed successfully.', data: result });
});

module.exports = {
  listPaymentAllocations,
  createPaymentAllocation,
  deletePaymentAllocation
};
