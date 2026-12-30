const { body, param } = require('express-validator');

const WARRANTY_TYPES = ['in_warranty', 'out_of_warranty', 'brand_warranty', 'store_warranty'];
const SERVICE_STATUSES = ['received', 'diagnosing', 'waiting_for_parts', 'in_progress', 'ready', 'delivered', 'cancelled'];
const PAYMENT_MODES = ['', 'cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'];

const serviceJobIdParamValidator = [
  param('id').isMongoId().withMessage('Valid ServiceJob ID is required.')
];

const createServiceJobValidator = [
  body('customerId').isMongoId().withMessage('Valid customerId is required.'),
  body('imeiId').optional({ nullable: true }).isMongoId().withMessage('imeiId must be a valid MongoDB ObjectId.'),
  body('assignedTo').optional({ nullable: true }).isMongoId().withMessage('assignedTo must be a valid MongoDB ObjectId.'),
  body('jobNumber').trim().notEmpty().withMessage('jobNumber is required.'),
  body('warrantyType').optional().isIn(WARRANTY_TYPES).withMessage('Invalid warrantyType.'),
  body('issue').trim().notEmpty().withMessage('issue description is required.'),
  body('diagnosis').optional().trim().isString(),
  body('status').optional().isIn(SERVICE_STATUSES).withMessage('Invalid service job status.'),
  body('estimatedCost').optional().isFloat({ min: 0 }).withMessage('estimatedCost must be non-negative.'),
  body('partsCost').optional().isFloat({ min: 0 }).withMessage('partsCost must be non-negative.'),
  body('finalCost').optional().isFloat({ min: 0 }).withMessage('finalCost must be non-negative.'),
  body('paymentMode').optional({ nullable: true }).isIn(PAYMENT_MODES).withMessage('Invalid paymentMode.'),
  body('collectPayment').optional().isBoolean().withMessage('collectPayment must be a boolean.'),
  body('expectedDate').optional({ nullable: true }).isISO8601().withMessage('expectedDate must be a valid ISO8601 date.'),
  body('completedAt').optional({ nullable: true }).isISO8601().withMessage('completedAt must be a valid ISO8601 date.')
];

const updateServiceJobValidator = [
  ...serviceJobIdParamValidator,
  body('customerId').optional().isMongoId().withMessage('Valid customerId is required.'),
  body('imeiId').optional({ nullable: true }).isMongoId().withMessage('imeiId must be a valid MongoDB ObjectId.'),
  body('assignedTo').optional({ nullable: true }).isMongoId().withMessage('assignedTo must be a valid MongoDB ObjectId.'),
  body('warrantyType').optional().isIn(WARRANTY_TYPES).withMessage('Invalid warrantyType.'),
  body('issue').optional().trim().notEmpty().withMessage('issue description cannot be empty.'),
  body('diagnosis').optional().trim().isString(),
  body('status').optional().isIn(SERVICE_STATUSES).withMessage('Invalid service job status.'),
  body('estimatedCost').optional().isFloat({ min: 0 }).withMessage('estimatedCost must be non-negative.'),
  body('partsCost').optional().isFloat({ min: 0 }).withMessage('partsCost must be non-negative.'),
  body('finalCost').optional().isFloat({ min: 0 }).withMessage('finalCost must be non-negative.'),
  body('paymentMode').optional({ nullable: true }).isIn(PAYMENT_MODES).withMessage('Invalid paymentMode.'),
  body('collectPayment').optional().isBoolean().withMessage('collectPayment must be a boolean.'),
  body('expectedDate').optional({ nullable: true }).isISO8601().withMessage('expectedDate must be a valid ISO8601 date.'),
  body('completedAt').optional({ nullable: true }).isISO8601().withMessage('completedAt must be a valid ISO8601 date.')
];

module.exports = {
  serviceJobIdParamValidator,
  createServiceJobValidator,
  updateServiceJobValidator
};
