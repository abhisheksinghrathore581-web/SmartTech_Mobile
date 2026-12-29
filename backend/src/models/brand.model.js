const mongoose = require('mongoose');

const brandSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    name: {
      type: String,
      required: [true, 'Brand name is required'],
      trim: true,
      maxlength: [100, 'Brand name cannot exceed 100 characters']
    },
    origin: {
      type: String,
      trim: true,
      default: ''
    },
    supportContact: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

brandSchema.index({ tenantId: 1, name: 1 }, { unique: true });
brandSchema.index({ tenantId: 1, isActive: 1 });

module.exports = mongoose.models.Brand || mongoose.model('Brand', brandSchema);
