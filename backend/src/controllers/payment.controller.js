const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const paymentService = require('../services/payment.service');

const listPayments = asyncHandler(async (req, res) => {
  const result = await paymentService.listPayments(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Payments retrieved.', data: result.items, meta: result.meta });
});

const getPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.getPaymentById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Payment retrieved.', data: payment });
});

const createPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.createPayment(req.tenantId, req.user._id, req.body);
  return sendCreated(res, 'Payment recorded successfully.', payment);
});

const cancelPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.cancelPayment(req.tenantId, req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Payment cancelled successfully.', data: payment });
});

module.exports = {
  listPayments,
  getPayment,
  createPayment,
  cancelPayment
};
