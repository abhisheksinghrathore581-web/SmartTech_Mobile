const mongoose = require('mongoose');

const serviceJobSchema = new mongoose.Schema(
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
    imeiId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IMEI',
      default: null
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Staff',
      default: null
    },
    jobNumber: {
      type: String,
      required: [true, 'Job number is required'],
      trim: true,
      uppercase: true
    },
    warrantyType: {
      type: String,
      enum: {
        values: ['in_warranty', 'out_of_warranty', 'brand_warranty', 'store_warranty'],
        message: 'Invalid warranty type'
      },
      default: 'out_of_warranty'
    },
    issue: {
      type: String,
      required: [true, 'Issue description is required'],
      trim: true
    },
    diagnosis: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: {
        values: ['received', 'diagnosing', 'waiting_for_parts', 'in_progress', 'ready', 'delivered', 'cancelled'],
        message: 'Invalid service job status'
      },
      default: 'received'
    },
    estimatedCost: {
      type: Number,
      min: [0, 'Estimated cost cannot be negative'],
      default: 0
    },
    partsCost: {
      type: Number,
      min: [0, 'Parts / shop cost cannot be negative'],
      default: 0
    },
    finalCost: {
      type: Number,
      min: [0, 'Final cost cannot be negative'],
      default: 0
    },
    paymentMode: {
      type: String,
      enum: {
        values: ['', 'cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'],
        message: 'Invalid payment mode'
      },
      default: ''
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null
    },
    imeiPreviousStatus: {
      type: String,
      default: ''
    },
    expectedDate: {
      type: Date,
      default: null
    },
    completedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

serviceJobSchema.index({ tenantId: 1, jobNumber: 1 }, { unique: true });
serviceJobSchema.index({ tenantId: 1, customerId: 1 });
serviceJobSchema.index({ tenantId: 1, assignedTo: 1 });
serviceJobSchema.index({ tenantId: 1, status: 1 });
serviceJobSchema.index({ imeiId: 1 });

module.exports = mongoose.models.ServiceJob || mongoose.model('ServiceJob', serviceJobSchema);
