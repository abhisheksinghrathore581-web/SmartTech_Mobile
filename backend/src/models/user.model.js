const mongoose = require('mongoose');
const { hashPassword, comparePassword } = require('../utils/password.util');

const userSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null
    },
    roleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      required: [true, 'Role ID is required']
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address']
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'inactive', 'locked'],
        message: 'Status must be active, inactive, or locked'
      },
      default: 'active'
    },
    lastLogin: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        return ret;
      }
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        return ret;
      }
    }
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index(
  { tenantId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { tenantId: { $type: 'objectId' } }
  }
);
userSchema.index({ tenantId: 1, roleId: 1 });
userSchema.index({ tenantId: 1, status: 1 });

userSchema.pre('save', async function hashUserPassword(next) {
  if (!this.isModified('password')) {
    return next();
  }
  this.password = await hashPassword(this.password);
  return next();
});

userSchema.methods.comparePassword = function compareUserPassword(candidatePassword) {
  return comparePassword(candidatePassword, this.password);
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
