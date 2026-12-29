const mongoose = require('mongoose');

const salesSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'Customer ID is required']
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required']
    },
    invoiceNumber: {
      type: String,
      required: [true, 'Invoice number is required'],
      trim: true,
      uppercase: true
    },
    invoiceDate: {
      type: Date,
      required: [true, 'Invoice date is required'],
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
    paidAmount: {
      type: Number,
      min: [0, 'Paid amount cannot be negative'],
      default: 0
    },
    balanceAmount: {
      type: Number,
      min: [0, 'Balance amount cannot be negative'],
      default: 0
    },
    paymentStatus: {
      type: String,
      enum: {
        values: ['unpaid', 'partial', 'paid'],
        message: 'Invalid payment status'
      },
      default: 'unpaid'
    },
    status: {
      type: String,
      enum: {
        values: ['draft', 'completed', 'partially_returned', 'returned', 'cancelled'],
        message: 'Invalid sales status'
      },
      default: 'completed'
    }
  },
  {
    timestamps: true
  }
);

salesSchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true });
salesSchema.index({ tenantId: 1, customerId: 1 });
salesSchema.index({ tenantId: 1, invoiceDate: -1 });
salesSchema.index({ tenantId: 1, paymentStatus: 1 });
salesSchema.index({ tenantId: 1, status: 1 });

module.exports = mongoose.models.Sales || mongoose.model('Sales', salesSchema);
