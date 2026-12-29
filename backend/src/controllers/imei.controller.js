const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const imeiService = require('../services/imei.service');

const listImeis = asyncHandler(async (req, res) => {
  const result = await imeiService.listImeis(req.tenantId, req.query);
  return sendSuccess(res, { message: 'IMEIs retrieved.', data: result.items, meta: result.meta });
});

const getImei = asyncHandler(async (req, res) => {
  const imei = await imeiService.getImeiById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'IMEI retrieved.', data: imei });
});

const createImei = asyncHandler(async (req, res) => {
  const imei = await imeiService.createImei(req.tenantId, req.body);
  return sendCreated(res, 'IMEI registered successfully.', imei);
});

const updateImei = asyncHandler(async (req, res) => {
  const imei = await imeiService.updateImei(req.tenantId, req.params.id, req.body);
  return sendSuccess(res, { message: 'IMEI updated successfully.', data: imei });
});

module.exports = {
  listImeis,
  getImei,
  createImei,
  updateImei
};
