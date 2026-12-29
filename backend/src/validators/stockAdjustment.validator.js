const { body, param } = require('express-validator');

const stockAdjustmentIdParamValidator = [
  param('id').isMongoId().withMessage('Valid StockAdjustment ID is required.')
];

const createStockAdjustmentValidator = [
  body('productId').isMongoId().withMessage('Valid productId is required.'),
  body('imeiId').optional({ nullable: true }).isMongoId().withMessage('imeiId must be a valid MongoDB ObjectId.'),
  body('adjustmentNumber').trim().notEmpty().withMessage('adjustmentNumber is required.'),
  body('adjustmentType')
    .isIn(['increase', 'decrease', 'damage', 'opening', 'audit'])
    .withMessage('Invalid adjustmentType.'),
  body('quantity').isInt({ min: 1 }).withMessage('quantity must be at least 1.'),
  body('reason').trim().notEmpty().withMessage('reason is required.'),
  body('adjustmentDate').optional().isISO8601().withMessage('adjustmentDate must be a valid ISO8601 date.'),
  body('status').optional().isIn(['pending', 'approved', 'cancelled']).withMessage('Invalid adjustment status.')
];

module.exports = {
  stockAdjustmentIdParamValidator,
  createStockAdjustmentValidator
};
