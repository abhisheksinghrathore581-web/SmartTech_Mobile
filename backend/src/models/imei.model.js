const mongoose = require('mongoose');

const imeiSchema = new mongoose.Schema(
  {
    purchaseItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseItem',
      required: [true, 'PurchaseItem ID is required']
    },
    imeiNumber: {
      type: String,
      required: [true, 'IMEI number is required'],
      trim: true
    },
    serialNumber: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: {
        values: ['in_stock', 'sold', 'returned_to_supplier', 'damaged', 'in_service'],
        message: 'Invalid IMEI status'
      },
      default: 'in_stock'
    },
    registeredAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

imeiSchema.index({ imeiNumber: 1 }, { unique: true });
imeiSchema.index({ purchaseItemId: 1 });
imeiSchema.index({ status: 1 });

module.exports = mongoose.models.IMEI || mongoose.model('IMEI', imeiSchema);
