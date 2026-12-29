const mongoose = require('mongoose');

const tenantSettingSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    currency: {
      type: String,
      required: [true, 'Currency is required'],
      trim: true,
      uppercase: true,
      default: 'INR'
    },
    timezone: {
      type: String,
      required: [true, 'Timezone is required'],
      trim: true,
      default: 'Asia/Kolkata'
    },
    dateFormat: {
      type: String,
      required: [true, 'Date format is required'],
      trim: true,
      default: 'DD/MM/YYYY'
    },
    invoicePrefix: {
      type: String,
      required: [true, 'Invoice prefix is required'],
      trim: true,
      uppercase: true,
      default: 'INV'
    },
    gstEnabled: {
      type: Boolean,
      default: true
    },
    invoiceTerms: {
      type: String,
      trim: true,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

tenantSettingSchema.index({ tenantId: 1 }, { unique: true });

module.exports = mongoose.models.TenantSetting || mongoose.model('TenantSetting', tenantSettingSchema);
