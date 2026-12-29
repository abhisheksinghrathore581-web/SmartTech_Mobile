const mongoose = require('mongoose');
const { ApiError } = require('./apiResponse.util');

/**
 * Assert that a value is a valid MongoDB ObjectId.
 * @param {*} id
 * @param {string} [label='ID']
 * @returns {mongoose.Types.ObjectId}
 */
function assertValidObjectId(id, label = 'ID') {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    throw new ApiError(400, `Invalid ${label} format.`);
  }
  return new mongoose.Types.ObjectId(String(id));
}

/**
 * Find a document by ID and verify it belongs to the specified tenant.
 * @param {import('mongoose').Model} Model
 * @param {*} id
 * @param {*} tenantId
 * @param {object} [options]
 * @param {string} [options.label]
 * @param {import('mongoose').ClientSession|null} [options.session]
 * @param {string} [options.select]
 * @returns {Promise<import('mongoose').Document>}
 */
async function findTenantRecord(Model, id, tenantId, options = {}) {
  const label = options.label || Model.modelName;
  const objectId = assertValidObjectId(id, `${label} ID`);
  const tenantObjectId = assertValidObjectId(tenantId, 'Tenant ID');

  let query = Model.findOne({ _id: objectId, tenantId: tenantObjectId });
  if (options.select) {
    query = query.select(options.select);
  }
  if (options.session) {
    query = query.session(options.session);
  }

  const doc = await query;
  if (!doc) {
    // Distinguish cross-tenant reference vs missing record without leaking details
    const existsElsewhere = await Model.exists({ _id: objectId }).session(options.session || null);
    if (existsElsewhere) {
      throw new ApiError(403, `${label} does not belong to the active tenant.`);
    }
    throw new ApiError(404, `${label} not found.`);
  }

  return doc;
}

/**
 * Verify a non-tenant-scoped child record exists (e.g. Permission, PurchaseItem).
 * @param {import('mongoose').Model} Model
 * @param {*} id
 * @param {object} [options]
 */
async function findRecordById(Model, id, options = {}) {
  const label = options.label || Model.modelName;
  const objectId = assertValidObjectId(id, `${label} ID`);
  let query = Model.findById(objectId);
  if (options.session) {
    query = query.session(options.session);
  }
  const doc = await query;
  if (!doc) {
    throw new ApiError(404, `${label} not found.`);
  }
  return doc;
}

module.exports = {
  assertValidObjectId,
  findTenantRecord,
  findRecordById
};
