const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required']
    },
    name: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      maxlength: [120, 'Customer name cannot exceed 120 characters']
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      match: [/^\d{10}$/, 'Phone number must be exactly 10 digits']
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: ''
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    address: {
      type: String,
      trim: true,
      default: ''
    },
    state: {
      type: String,
      trim: true,
      default: ''
    },
    customerType: {
      type: String,
      enum: {
        values: ['retail', 'wholesale', 'b2b', 'walkin'],
        message: 'Customer type must be retail, wholesale, b2b, or walkin'
      },
      default: 'retail'
    },
    openingBalance: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true
  }
);

customerSchema.index({ tenantId: 1, phone: 1 });
customerSchema.index({ tenantId: 1, name: 1 });
customerSchema.index({ tenantId: 1, customerType: 1 });

module.exports = mongoose.models.Customer || mongoose.model('Customer', customerSchema);
