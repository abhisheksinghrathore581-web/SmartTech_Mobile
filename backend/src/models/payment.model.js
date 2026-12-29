const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required']
    },
    paymentType: {
      type: String,
      required: [true, 'Payment type is required'],
      enum: {
        values: ['receipt', 'payment'],
        message: 'Payment type must be receipt or payment'
      }
    },
    partyType: {
      type: String,
      required: [true, 'Party type is required'],
      enum: {
        values: ['Customer', 'Supplier'],
        message: 'Party type must be Customer or Supplier'
      }
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Party ID is required'],
      refPath: 'partyType'
    },
    paymentNumber: {
      type: String,
      required: [true, 'Payment number is required'],
      trim: true,
      uppercase: true
    },
    paymentDate: {
      type: Date,
      required: [true, 'Payment date is required'],
      default: Date.now
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: [0.01, 'Payment amount must be greater than 0']
    },
    paymentMode: {
      type: String,
      required: [true, 'Payment mode is required'],
      enum: {
        values: ['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'],
        message: 'Invalid payment mode'
      }
    },
    reference: {
      type: String,
      trim: true,
      default: ''
    },
    notes: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'completed', 'cancelled'],
        message: 'Invalid payment status'
      },
      default: 'completed'
    }
  },
  {
    timestamps: true
  }
);

paymentSchema.index({ tenantId: 1, paymentNumber: 1 }, { unique: true });
paymentSchema.index({ tenantId: 1, partyType: 1, partyId: 1 });
paymentSchema.index({ tenantId: 1, paymentDate: -1 });
paymentSchema.index({ tenantId: 1, status: 1 });

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
