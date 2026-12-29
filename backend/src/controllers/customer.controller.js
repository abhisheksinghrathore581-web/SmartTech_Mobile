const Customer = require('../models/customer.model');
const Sales = require('../models/sales.model');
const ServiceJob = require('../models/serviceJob.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };
  if (req.query.customerType) filter.customerType = req.query.customerType;

  const [items, total] = await Promise.all([
    Customer.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Customer.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Customers retrieved.',
    data: items,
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
