const mongoose = require('mongoose');

const purchaseSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier ID is required']
    },
    purchaseNumber: {
      type: String,
      required: [true, 'Purchase number is required'],
      trim: true,
      uppercase: true
    },
    supplierInvoiceNumber: {
      type: String,
      trim: true,
      default: ''
    },
    purchaseDate: {
      type: Date,
      required: [true, 'Purchase date is required'],
      default: Date.now
    },
    subtotal: {
      type: Number,
      required: [true, 'Subtotal is required'],
      min: [0, 'Subtotal cannot be negative']
    },
    discount: {
      type: Number,
      min: [0, 'Discount cannot be negative'],
      default: 0
    },
    taxAmount: {
      type: Number,
      min: [0, 'Tax amount cannot be negative'],
      default: 0
    },
    grandTotal: {
      type: Number,
      required: [true, 'Grand total is required'],
      min: [0, 'Grand total cannot be negative']
    },
    status: {
      type: String,
      enum: {
        values: ['draft', 'received', 'partially_returned', 'returned', 'cancelled'],
        message: 'Invalid purchase status'
      },
      default: 'received'
    }
  },
  {
    timestamps: true
  }
);

purchaseSchema.index({ tenantId: 1, purchaseNumber: 1 }, { unique: true });
purchaseSchema.index({ tenantId: 1, supplierId: 1 });
purchaseSchema.index({ tenantId: 1, purchaseDate: -1 });
purchaseSchema.index({ tenantId: 1, status: 1 });

module.exports = mongoose.models.Purchase || mongoose.model('Purchase', purchaseSchema);
