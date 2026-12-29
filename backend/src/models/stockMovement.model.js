const mongoose = require('mongoose');

const stockMovementSchema = new mongoose.Schema(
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
    imeiId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IMEI',
      default: null
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required']
    },
    referenceType: {
      type: String,
      required: [true, 'Reference type is required'],
      enum: {
        values: ['Purchase', 'PurchaseReturn', 'Sales', 'SalesReturn', 'StockAdjustment'],
        message: 'Invalid stock movement reference type'
      }
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Reference ID is required'],
      refPath: 'referenceType'
    },
    movementType: {
      type: String,
      required: [true, 'Movement type is required'],
      enum: {
        values: [
          'purchase_in',
          'purchase_return_out',
          'sale_out',
          'sales_return_in',
          'adjustment_in',
          'adjustment_out'
        ],
        message: 'Invalid stock movement type'
      }
    },
    quantityIn: {
      type: Number,
      min: [0, 'Quantity in cannot be negative'],
      default: 0
    },
    quantityOut: {
      type: Number,
      min: [0, 'Quantity out cannot be negative'],
      default: 0
    },
    balanceAfter: {
      type: Number,
      required: [true, 'Balance after movement is required'],
      min: [0, 'Balance after movement cannot be negative']
    },
    movementDate: {
      type: Date,
      required: [true, 'Movement date is required'],
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

stockMovementSchema.index({ tenantId: 1, productId: 1, movementDate: -1 });
stockMovementSchema.index({ tenantId: 1, referenceType: 1, referenceId: 1 });
stockMovementSchema.index({ imeiId: 1 });

module.exports = mongoose.models.StockMovement || mongoose.model('StockMovement', stockMovementSchema);
