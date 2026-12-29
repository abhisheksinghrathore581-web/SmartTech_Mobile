const { body, param } = require('express-validator');

const PAYMENT_MODES = ['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other'];

const expenseIdParamValidator = [
  param('id').isMongoId().withMessage('Valid Expense ID is required.')
];

const createExpenseValidator = [
  body('category').trim().notEmpty().withMessage('category is required.'),
  body('description').trim().notEmpty().withMessage('description is required.'),
  body('amount').isFloat({ gt: 0 }).withMessage('amount must be greater than 0.'),
  body('paymentMode').optional().isIn(PAYMENT_MODES).withMessage('Invalid paymentMode.'),
  body('paidTo').optional().trim().isString(),
  body('reference').optional().trim().isString(),
  body('expenseDate').optional().isISO8601().withMessage('expenseDate must be a valid ISO8601 date.')
];

const updateExpenseValidator = [
  ...expenseIdParamValidator,
  body('category').optional().trim().notEmpty().withMessage('category cannot be empty.'),
  body('description').optional().trim().notEmpty().withMessage('description cannot be empty.'),
  body('amount').optional().isFloat({ gt: 0 }).withMessage('amount must be greater than 0.'),
  body('paymentMode').optional().isIn(PAYMENT_MODES).withMessage('Invalid paymentMode.'),
  body('paidTo').optional().trim().isString(),
  body('reference').optional().trim().isString(),
  body('expenseDate').optional().isISO8601().withMessage('expenseDate must be a valid ISO8601 date.')
];

module.exports = {
  expenseIdParamValidator,
  createExpenseValidator,
  updateExpenseValidator
};
