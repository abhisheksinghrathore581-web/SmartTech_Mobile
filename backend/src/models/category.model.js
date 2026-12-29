const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      maxlength: [100, 'Category name cannot exceed 100 characters']
    },
    type: {
      type: String,
      required: [true, 'Category type is required'],
      enum: {
        values: ['smartphone', 'tablet', 'feature_phone', 'accessory', 'spare_part', 'wearable', 'other'],
        message: 'Invalid category type'
      },
      default: 'smartphone'
    },
    defaultHsn: {
      type: String,
      trim: true,
      default: ''
    },
    defaultGst: {
      type: Number,
      min: [0, 'Default GST cannot be negative'],
      max: [100, 'Default GST cannot exceed 100'],
      default: 18
    },
    trackImei: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

categorySchema.index({ tenantId: 1, name: 1 }, { unique: true });
categorySchema.index({ tenantId: 1, type: 1 });

module.exports = mongoose.models.Category || mongoose.model('Category', categorySchema);
