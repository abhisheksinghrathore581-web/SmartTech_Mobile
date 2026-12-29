const mongoose = require('mongoose');

const permissionSchema = new mongoose.Schema(
  {
    module: {
      type: String,
      required: [true, 'Module name is required'],
      trim: true,
      lowercase: true
    },
    action: {
      type: String,
      required: [true, 'Action name is required'],
      trim: true,
      lowercase: true
    },
    description: {
      type: String,
      trim: true,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

permissionSchema.index({ module: 1, action: 1 }, { unique: true });

module.exports = mongoose.models.Permission || mongoose.model('Permission', permissionSchema);
