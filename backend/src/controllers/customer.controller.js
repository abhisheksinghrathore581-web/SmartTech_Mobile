const Customer = require('../models/customer.model');
const Sales = require('../models/sales.model');
const SalesReturn = require('../models/salesReturn.model');
const ServiceJob = require('../models/serviceJob.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };
  if (req.query.customerType) filter.customerType = req.query.customerType;

  const [items, total] = await Promise.all([
    Customer.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Customer.countDocuments(filter)
  ]);

  const customerIds = items.map((c) => c._id);
  const activeSales = customerIds.length > 0
    ? await Sales.find({
        tenantId: req.tenantId,
        customerId: { $in: customerIds },
        status: { $in: ['completed', 'partially_returned', 'returned'] }
      }).lean()
    : [];

  const activeSaleIds = activeSales.map((s) => s._id);
  const salesReturns = activeSaleIds.length > 0
    ? await SalesReturn.find({
        tenantId: req.tenantId,
        salesId: { $in: activeSaleIds },
        status: { $ne: 'cancelled' }
      }).lean()
    : [];

  const returnedBySaleId = new Map();
  for (const sr of salesReturns) {
    const key = String(sr.salesId);
    returnedBySaleId.set(key, round2((returnedBySaleId.get(key) || 0) + sr.grandTotal));
  }

  const dueByCustomerId = new Map();
  for (const s of activeSales) {
    const retAmt = returnedBySaleId.get(String(s._id)) || 0;
    const netDue = Math.max(0, round2(s.grandTotal - retAmt));
    const remaining = Math.max(0, round2(netDue - (Number(s.paidAmount) || 0)));
    const custKey = String(s.customerId);
    dueByCustomerId.set(custKey, round2((dueByCustomerId.get(custKey) || 0) + remaining));
  }

  const enrichedItems = items.map((customer) => ({
    ...customer,
    balance: round2((Number(customer.openingBalance) || 0) + (dueByCustomerId.get(String(customer._id)) || 0))
  }));

  return sendSuccess(res, {
    message: 'Customers retrieved.',
    data: enrichedItems,
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getCustomer = asyncHandler(async (req, res) => {
  const customer = await findTenantRecord(Customer, req.params.id, req.tenantId, { label: 'Customer' });
  return sendSuccess(res, { message: 'Customer retrieved.', data: customer });
});

const createCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.create({
    tenantId: req.tenantId,
    name: req.body.name,
    phone: req.body.phone,
    email: req.body.email || '',
    gstin: req.body.gstin || '',
    address: req.body.address || '',
    state: req.body.state || '',
    customerType: req.body.customerType || 'retail',
    openingBalance: req.body.openingBalance || 0
  });
  return sendCreated(res, 'Customer created successfully.', customer);
});

const updateCustomer = asyncHandler(async (req, res) => {
  const customer = await findTenantRecord(Customer, req.params.id, req.tenantId, { label: 'Customer' });
  const fields = ['name', 'phone', 'email', 'gstin', 'address', 'state', 'customerType', 'openingBalance'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      customer[field] = req.body[field];
    }
  }
  await customer.save();
  return sendSuccess(res, { message: 'Customer updated successfully.', data: customer });
});

const deleteCustomer = asyncHandler(async (req, res) => {
  const customer = await findTenantRecord(Customer, req.params.id, req.tenantId, { label: 'Customer' });
  const [salesCount, jobCount] = await Promise.all([
    Sales.countDocuments({ tenantId: req.tenantId, customerId: customer._id }),
    ServiceJob.countDocuments({ tenantId: req.tenantId, customerId: customer._id })
  ]);

  if (salesCount > 0 || jobCount > 0) {
    throw new ApiError(409, 'Cannot delete customer with existing sales or service jobs.');
  }

  await customer.deleteOne();
  return sendSuccess(res, { message: 'Customer deleted successfully.', data: { id: customer._id } });
});

module.exports = {
  listCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer
};
