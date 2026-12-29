const mongoose = require('mongoose');

const stockAdjustmentSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product ID is required']
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required']
    },
    adjustmentNumber: {
      type: String,
      required: [true, 'Adjustment number is required'],
      trim: true,
      uppercase: true
    },
    adjustmentType: {
      type: String,
      required: [true, 'Adjustment type is required'],
      enum: {
        values: ['increase', 'decrease', 'damage', 'opening', 'audit'],
        message: 'Invalid adjustment type'
      }
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Adjustment quantity must be at least 1']
    },
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      trim: true
    },
    adjustmentDate: {
      type: Date,
      required: [true, 'Adjustment date is required'],
      default: Date.now
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'approved', 'cancelled'],
        message: 'Invalid adjustment status'
      },
      default: 'approved'
    }
  },
  {
    timestamps: true
  }
);

stockAdjustmentSchema.index({ tenantId: 1, adjustmentNumber: 1 }, { unique: true });
stockAdjustmentSchema.index({ tenantId: 1, productId: 1 });
stockAdjustmentSchema.index({ tenantId: 1, adjustmentDate: -1 });

module.exports = mongoose.models.StockAdjustment || mongoose.model('StockAdjustment', stockAdjustmentSchema);
