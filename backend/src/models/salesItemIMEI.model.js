const mongoose = require('mongoose');

const salesItemIMEISchema = new mongoose.Schema(
  {
    salesItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SalesItem',
      required: [true, 'SalesItem ID is required']
    },
    imeiId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IMEI',
      required: [true, 'IMEI ID is required']
    }
  },
  {
    timestamps: true
  }
);

salesItemIMEISchema.index({ salesItemId: 1, imeiId: 1 }, { unique: true });
salesItemIMEISchema.index({ imeiId: 1 });

module.exports = mongoose.models.SalesItemIMEI || mongoose.model('SalesItemIMEI', salesItemIMEISchema);
