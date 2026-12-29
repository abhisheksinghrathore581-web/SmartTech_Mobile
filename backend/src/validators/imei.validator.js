const { body, param } = require('express-validator');

const IMEI_STATUSES = ['in_stock', 'sold', 'returned_to_supplier', 'damaged', 'in_service'];

const imeiIdParamValidator = [
  param('id').isMongoId().withMessage('Valid IMEI ID is required.')
];

const createImeiValidator = [
  body('purchaseItemId').isMongoId().withMessage('Valid purchaseItemId is required.'),
  body('imeiNumber').trim().notEmpty().withMessage('imeiNumber is required.'),
  body('serialNumber').optional().trim().isString(),
  body('status').optional().isIn(IMEI_STATUSES).withMessage('Invalid IMEI status.')
];

const updateImeiValidator = [
  ...imeiIdParamValidator,
  body('serialNumber').optional().trim().isString(),
  body('status').optional().isIn(IMEI_STATUSES).withMessage('Invalid IMEI status.')
];

module.exports = {
  imeiIdParamValidator,
  createImeiValidator,
  updateImeiValidator
};
