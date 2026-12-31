const Tenant = require('../models/tenant.model');

const DEFAULT_TENANT = {
  businessName: 'SmartTech Mobile',
  ownerName: 'Store Owner',
  email: 'admin@smarttechmobile.local',
  phone: '9999999999',
  gstin: '',
  address: 'Main Store',
  state: 'Gujarat',
  status: 'active'
};

/**
 * Idempotently seed the single store Tenant record.
 * Does not overwrite existing user-modified fields after initial creation.
 * @returns {Promise<import('mongoose').Document>}
 */
async function seedTenant() {
  const existing = await Tenant.findOne({ email: DEFAULT_TENANT.email });
  if (existing) {
    return existing;
  }

  const tenant = await Tenant.findOneAndUpdate(
    { email: DEFAULT_TENANT.email },
    { $setOnInsert: DEFAULT_TENANT },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return tenant;
}

module.exports = {
  DEFAULT_TENANT,
  seedTenant
};
