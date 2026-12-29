const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess } = require('../utils/apiResponse.util');
const auditLogService = require('../services/auditLog.service');

const listAuditLogs = asyncHandler(async (req, res) => {
  const result = await auditLogService.listAuditLogs(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Audit logs retrieved.', data: result.items, meta: result.meta });
});

module.exports = {
  listAuditLogs
};
