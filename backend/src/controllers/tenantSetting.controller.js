const TenantSetting = require('../models/tenantSetting.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');
const { recordAuditLog } = require('../services/auditLog.service');

const getTenantSetting = asyncHandler(async (req, res) => {
  const setting = await TenantSetting.findOne({ tenantId: req.tenantId });
  return sendSuccess(res, {
    message: 'Tenant settings retrieved.',
    data: setting
  });
});

const upsertTenantSetting = asyncHandler(async (req, res) => {
  const allowedFields = ['currency', 'timezone', 'dateFormat', 'invoicePrefix', 'gstEnabled', 'invoiceTerms'];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const setting = await TenantSetting.findOneAndUpdate(
    { tenantId: req.tenantId },
    { $set: { ...updates, tenantId: req.tenantId } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'UPDATE',
    module: 'tenant_setting',
    description: 'Updated tenant settings'
  });

  return sendSuccess(res, {
    message: 'Tenant settings saved successfully.',
    data: setting
  });
});

module.exports = {
  getTenantSetting,
  upsertTenantSetting
};
