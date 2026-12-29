const mongoose = require('mongoose');

const purchaseReturnItemSchema = new mongoose.Schema(
  {
    purchaseReturnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseReturn',
      required: [true, 'Purchase return ID is required']
    },
    purchaseItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseItem',
      required: [true, 'Purchase item ID is required']
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1']
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required'],
      min: [0, 'Unit price cannot be negative']
    },
    discount: {
      type: Number,
      min: [0, 'Discount cannot be negative'],
      default: 0
    },
    gstRate: {
      type: Number,
      min: [0, 'GST rate cannot be negative'],
      max: [100, 'GST rate cannot exceed 100'],
      default: 0
    },
    taxableAmount: {
      type: Number,
      required: [true, 'Taxable amount is required'],
      min: [0, 'Taxable amount cannot be negative']
    },
    taxAmount: {
      type: Number,
      required: [true, 'Tax amount is required'],
      min: [0, 'Tax amount cannot be negative']
    },
    totalAmount: {
      type: Number,
      required: [true, 'Total amount is required'],
      min: [0, 'Total amount cannot be negative']
    }
  },
  {
    timestamps: true
  }
);

purchaseReturnItemSchema.index({ purchaseReturnId: 1 });
purchaseReturnItemSchema.index({ purchaseItemId: 1 });

module.exports = mongoose.models.PurchaseReturnItem || mongoose.model('PurchaseReturnItem', purchaseReturnItemSchema);
