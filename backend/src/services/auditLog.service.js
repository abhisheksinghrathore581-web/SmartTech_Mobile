const AuditLog = require('../models/auditLog.model');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

/**
 * Record an audit log entry.
 */
async function recordAuditLog({ tenantId, userId = null, action, module, description, session = null }) {
  const payload = {
    tenantId,
    userId,
    action: String(action).toUpperCase(),
    module: String(module).toLowerCase(),
    description
  };

  if (session) {
    const [doc] = await AuditLog.create([payload], { session });
    return doc;
  }

  return AuditLog.create(payload);
}

/**
 * List audit logs scoped to the active tenant.
 */
async function listAuditLogs(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenantId };

  if (query.module) {
    filter.module = String(query.module).toLowerCase();
  }
  if (query.action) {
    filter.action = String(query.action).toUpperCase();
  }
  if (query.userId) {
    filter.userId = query.userId;
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('userId', 'email status')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter)
  ]);

  return {
    items,
    meta: buildPaginationMeta(total, page, limit)
  };
}

module.exports = {
  recordAuditLog,
  listAuditLogs
};
