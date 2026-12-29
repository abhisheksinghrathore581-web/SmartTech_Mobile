const mongoose = require('mongoose');

const purchaseReturnSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      required: [true, 'Purchase ID is required']
    },
    returnNumber: {
      type: String,
      required: [true, 'Return number is required'],
      trim: true,
      uppercase: true
    },
    returnDate: {
      type: Date,
      required: [true, 'Return date is required'],
      default: Date.now
    },
    reason: {
      type: String,
      required: [true, 'Return reason is required'],
      trim: true
    },
    subtotal: {
      type: Number,
      required: [true, 'Subtotal is required'],
      min: [0, 'Subtotal cannot be negative']
    },
    taxAmount: {
      type: Number,
      required: [true, 'Tax amount is required'],
      min: [0, 'Tax amount cannot be negative']
    },
    grandTotal: {
      type: Number,
      required: [true, 'Grand total is required'],
      min: [0, 'Grand total cannot be negative']
    },
    status: {
      type: String,
      enum: {
        values: ['draft', 'completed', 'cancelled'],
        message: 'Invalid purchase return status'
      },
      default: 'completed'
    }
  },
  {
    timestamps: true
  }
);

purchaseReturnSchema.index({ tenantId: 1, returnNumber: 1 }, { unique: true });
purchaseReturnSchema.index({ tenantId: 1, purchaseId: 1 });
purchaseReturnSchema.index({ tenantId: 1, returnDate: -1 });

module.exports = mongoose.models.PurchaseReturn || mongoose.model('PurchaseReturn', purchaseReturnSchema);
