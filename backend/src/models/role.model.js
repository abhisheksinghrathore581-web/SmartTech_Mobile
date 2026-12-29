const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null
    },
    name: {
      type: String,
      required: [true, 'Role name is required'],
      trim: true,
      maxlength: [80, 'Role name cannot exceed 80 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

roleSchema.index(
  { tenantId: 1, name: 1 },
  {
    unique: true,
    partialFilterExpression: { tenantId: { $type: 'objectId' } }
  }
);
roleSchema.index(
  { name: 1 },
  {
    unique: true,
    partialFilterExpression: { tenantId: null }
  }
);
roleSchema.index({ tenantId: 1, isActive: 1 });

module.exports = mongoose.models.Role || mongoose.model('Role', roleSchema);
