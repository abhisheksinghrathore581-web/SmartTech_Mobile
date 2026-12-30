const mongoose = require('mongoose');

const paymentAllocationSchema = new mongoose.Schema(
  {
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: [true, 'Payment ID is required']
    },
    invoiceType: {
      type: String,
      required: [true, 'Invoice type is required'],
      enum: {
        values: ['Sales', 'SalesReturn', 'Purchase', 'PurchaseReturn', 'ServiceJob'],
        message: 'Invoice type must be Sales, SalesReturn, Purchase, PurchaseReturn, or ServiceJob'
      }
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Invoice ID is required'],
      refPath: 'invoiceType'
    },
    allocatedAmount: {
      type: Number,
      required: [true, 'Allocated amount is required'],
      min: [0.01, 'Allocated amount must be greater than 0']
    },
    allocatedDate: {
      type: Date,
      required: [true, 'Allocated date is required'],
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

paymentAllocationSchema.index({ paymentId: 1 });
paymentAllocationSchema.index({ invoiceType: 1, invoiceId: 1 });
paymentAllocationSchema.index({ paymentId: 1, invoiceType: 1, invoiceId: 1 });

module.exports = mongoose.models.PaymentAllocation || mongoose.model('PaymentAllocation', paymentAllocationSchema);
