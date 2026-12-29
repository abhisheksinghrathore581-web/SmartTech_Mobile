const Expense = require('../models/expense.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { recordAuditLog } = require('../services/auditLog.service');

const listExpenses = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: '-expenseDate' });
  const filter = { tenantId: req.tenantId };
  if (req.query.category) filter.category = req.query.category;

  const [items, total] = await Promise.all([
    Expense.find(filter).populate('userId', 'email').sort(sort).skip(skip).limit(limit).lean(),
    Expense.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Expenses retrieved.',
    data: items,
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getExpense = asyncHandler(async (req, res) => {
  const expense = await findTenantRecord(Expense, req.params.id, req.tenantId, { label: 'Expense' });
  await expense.populate('userId', 'email');
  return sendSuccess(res, { message: 'Expense retrieved.', data: expense });
});

const createExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.create({
    tenantId: req.tenantId,
    userId: req.user._id,
    category: req.body.category,
    description: req.body.description,
    amount: req.body.amount,
    paymentMode: req.body.paymentMode || 'cash',
    paidTo: req.body.paidTo || '',
    reference: req.body.reference || '',
    expenseDate: req.body.expenseDate || new Date()
  });

  await recordAuditLog({
    tenantId: req.tenantId,
    userId: req.user._id,
    action: 'CREATE',
    module: 'expense',
    description: `Recorded expense ${expense.category}: ${expense.amount}`
  });

  return sendCreated(res, 'Expense created successfully.', expense);
});

const updateExpense = asyncHandler(async (req, res) => {
  const expense = await findTenantRecord(Expense, req.params.id, req.tenantId, { label: 'Expense' });
  const fields = ['category', 'description', 'amount', 'paymentMode', 'paidTo', 'reference', 'expenseDate'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      expense[field] = req.body[field];
    }
  }
  await expense.save();
  return sendSuccess(res, { message: 'Expense updated successfully.', data: expense });
});

const deleteExpense = asyncHandler(async (req, res) => {
  const expense = await findTenantRecord(Expense, req.params.id, req.tenantId, { label: 'Expense' });
  await expense.deleteOne();
  return sendSuccess(res, { message: 'Expense deleted successfully.', data: { id: expense._id } });
});

module.exports = {
  listExpenses,
  getExpense,
  createExpense,
  updateExpense,
  deleteExpense
};
