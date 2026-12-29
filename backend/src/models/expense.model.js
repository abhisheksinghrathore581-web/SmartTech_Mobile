const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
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
    category: {
      type: String,
      required: [true, 'Expense category is required'],
      trim: true
    },
    description: {
      type: String,
      required: [true, 'Expense description is required'],
      trim: true
    },
    amount: {
      type: Number,
      required: [true, 'Expense amount is required'],
      min: [0.01, 'Expense amount must be greater than 0']
    },
    paymentMode: {
      type: String,
      required: [true, 'Payment mode is required'],
      enum: {
        values: ['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'],
        message: 'Invalid payment mode'
      },
      default: 'cash'
    },
    paidTo: {
      type: String,
      trim: true,
      default: ''
    },
    reference: {
      type: String,
      trim: true,
      default: ''
    },
    expenseDate: {
      type: Date,
      required: [true, 'Expense date is required'],
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

expenseSchema.index({ tenantId: 1, expenseDate: -1 });
expenseSchema.index({ tenantId: 1, category: 1 });

module.exports = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
