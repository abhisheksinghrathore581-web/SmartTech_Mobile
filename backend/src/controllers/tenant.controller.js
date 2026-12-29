const Tenant = require('../models/tenant.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess } = require('../utils/apiResponse.util');
const { recordAuditLog } = require('../services/auditLog.service');

const getTenant = asyncHandler(async (req, res) => {
  const tenant = await Tenant.findById(req.tenantId);
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  return sendSuccess(res, {
    message: 'Tenant retrieved.',
    data: tenant
  });
});

const updateTenant = asyncHandler(async (req, res) => {
  const tenant = await Tenant.findById(req.tenantId);
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const allowedFields = ['businessName', 'ownerName', 'email', 'phone', 'gstin', 'address', 'state', 'status'];
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      tenant[field] = req.body[field];
    }
  }

  await tenant.save();

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'UPDATE',
    module: 'tenant',
    description: `Updated store profile for ${tenant.businessName}`
  });

  return sendSuccess(res, {
    message: 'Tenant updated successfully.',
    data: tenant
  });
});

module.exports = {
  getTenant,
  updateTenant
};
