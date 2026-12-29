const express = require('express');
const expenseController = require('../controllers/expense.controller');
const authenticate = require('../middlewares/auth.middleware');
const enforceTenantContext = require('../middlewares/tenant.middleware');
const authorize = require('../middlewares/authorize.middleware');
const validateRequest = require('../middlewares/validate.middleware');
const {
  expenseIdParamValidator,
  createExpenseValidator,
  updateExpenseValidator
} = require('../validators/expense.validator');

const router = express.Router();

router.use(authenticate, enforceTenantContext);

router.get('/', authorize('expense', 'read'), expenseController.listExpenses);
router.get('/:id', authorize('expense', 'read'), expenseIdParamValidator, validateRequest, expenseController.getExpense);
router.post('/', authorize('expense', 'create'), createExpenseValidator, validateRequest, expenseController.createExpense);
router.put('/:id', authorize('expense', 'update'), updateExpenseValidator, validateRequest, expenseController.updateExpense);
router.delete('/:id', authorize('expense', 'delete'), expenseIdParamValidator, validateRequest, expenseController.deleteExpense);

module.exports = router;
