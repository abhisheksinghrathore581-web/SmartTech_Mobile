const TenantSetting = require('../models/tenantSetting.model');

/**
 * Idempotently seed default TenantSetting for the store tenant.
 * @param {import('mongoose').Types.ObjectId} tenantId
 * @returns {Promise<import('mongoose').Document>}
 */
async function seedTenantSetting(tenantId) {
  const defaults = {
    tenantId,
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    invoicePrefix: 'STM',
    gstEnabled: true,
    invoiceTerms: 'Goods once sold will be exchanged only as per store warranty terms.'
  };

  return TenantSetting.findOneAndUpdate(
    { tenantId },
    { $setOnInsert: defaults },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

module.exports = {
  seedTenantSetting
};
