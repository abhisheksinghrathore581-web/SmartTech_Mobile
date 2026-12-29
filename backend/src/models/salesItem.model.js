const mongoose = require('mongoose');

const salesItemSchema = new mongoose.Schema(
  {
    salesId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Sales',
      required: [true, 'Sales ID is required']
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product ID is required']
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

salesItemSchema.index({ salesId: 1 });
salesItemSchema.index({ productId: 1 });

module.exports = mongoose.models.SalesItem || mongoose.model('SalesItem', salesItemSchema);
