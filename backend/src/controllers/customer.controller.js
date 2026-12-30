const Customer = require('../models/customer.model');
const Sales = require('../models/sales.model');
const SalesReturn = require('../models/salesReturn.model');
const Payment = require('../models/payment.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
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
  const [activeSales, completedPayments, deliveredServiceJobs] = customerIds.length > 0
    ? await Promise.all([
        Sales.find({
          tenantId: req.tenantId,
          customerId: { $in: customerIds },
          status: { $in: ['completed', 'partially_returned', 'returned'] }
        }).lean(),
        Payment.find({
          tenantId: req.tenantId,
          partyType: 'Customer',
          partyId: { $in: customerIds },
          paymentType: { $in: ['receipt', 'payment'] },
          status: 'completed'
        }).lean(),
        ServiceJob.find({
          tenantId: req.tenantId,
          customerId: { $in: customerIds },
          status: 'delivered',
          finalCost: { $gt: 0 }
        }).lean()
      ])
    : [[], [], []];

  const activeSaleIds = activeSales.map((s) => s._id);
  const paymentIds = completedPayments.map((p) => p._id);
  const deliveredJobIds = deliveredServiceJobs.map((j) => j._id);
  const [salesReturns, paymentAllocations, serviceJobAllocations] = await Promise.all([
    activeSaleIds.length > 0
      ? SalesReturn.find({
          tenantId: req.tenantId,
          salesId: { $in: activeSaleIds },
          status: { $ne: 'cancelled' }
        }).lean()
      : [],
    paymentIds.length > 0
      ? PaymentAllocation.find({ paymentId: { $in: paymentIds } }).lean()
      : [],
    deliveredJobIds.length > 0
      ? PaymentAllocation.find({ invoiceType: 'ServiceJob', invoiceId: { $in: deliveredJobIds } }).lean()
      : []
  ]);

  const returnedBySaleId = new Map();
  const returnToSaleId = new Map();
  const salesReturnIds = [];
  for (const sr of salesReturns) {
    const key = String(sr.salesId);
    returnedBySaleId.set(key, round2((returnedBySaleId.get(key) || 0) + sr.grandTotal));
    returnToSaleId.set(String(sr._id), key);
    salesReturnIds.push(sr._id);
  }

  const returnRefundAllocations = salesReturnIds.length > 0
    ? await PaymentAllocation.find({
        invoiceType: 'SalesReturn',
        invoiceId: { $in: salesReturnIds }
      }).lean()
    : [];

  const refundedBySaleId = new Map();
  for (const alloc of returnRefundAllocations) {
    const saleKey = returnToSaleId.get(String(alloc.invoiceId));
    if (saleKey) {
      refundedBySaleId.set(saleKey, round2((refundedBySaleId.get(saleKey) || 0) + alloc.allocatedAmount));
    }
  }

  const paidByServiceJobId = new Map();
  for (const alloc of serviceJobAllocations) {
    const key = String(alloc.invoiceId);
    paidByServiceJobId.set(key, round2((paidByServiceJobId.get(key) || 0) + (Number(alloc.allocatedAmount) || 0)));
  }

  const allocatedByPaymentId = new Map();
  for (const alloc of paymentAllocations) {
    const key = String(alloc.paymentId);
    allocatedByPaymentId.set(key, round2((allocatedByPaymentId.get(key) || 0) + alloc.allocatedAmount));
  }

  const unallocatedCreditByCustomerId = new Map();
  const unallocatedRefundsByCustomerId = new Map();
  for (const pay of completedPayments) {
    const unallocated = Math.max(0, round2(pay.amount - (allocatedByPaymentId.get(String(pay._id)) || 0)));
    if (unallocated > 0) {
      const custKey = String(pay.partyId);
      if (pay.paymentType === 'receipt') {
        unallocatedCreditByCustomerId.set(
          custKey,
          round2((unallocatedCreditByCustomerId.get(custKey) || 0) + unallocated)
        );
      } else {
        unallocatedRefundsByCustomerId.set(
          custKey,
          round2((unallocatedRefundsByCustomerId.get(custKey) || 0) + unallocated)
        );
      }
    }
  }

  const dueByCustomerId = new Map();
  const refundDueByCustomerId = new Map();
  for (const s of activeSales) {
    const saleKey = String(s._id);
    const retAmt = returnedBySaleId.get(saleKey) || 0;
    const refundedAmt = refundedBySaleId.get(saleKey) || 0;
    const netDue = Math.max(0, round2(s.grandTotal - retAmt));
    const netPaid = Math.max(0, round2((Number(s.paidAmount) || 0) - refundedAmt));
    const remaining = Math.max(0, round2(netDue - netPaid));
    const overpaidRefundable = Math.max(0, round2((Number(s.paidAmount) || 0) - netDue - refundedAmt));
    const custKey = String(s.customerId);
    dueByCustomerId.set(custKey, round2((dueByCustomerId.get(custKey) || 0) + remaining));
    if (overpaidRefundable > 0) {
      refundDueByCustomerId.set(custKey, round2((refundDueByCustomerId.get(custKey) || 0) + overpaidRefundable));
    }
  }
  for (const job of deliveredServiceJobs) {
    const paid = paidByServiceJobId.get(String(job._id)) || 0;
    const remaining = Math.max(0, round2((Number(job.finalCost) || 0) - paid));
    if (remaining > 0) {
      const custKey = String(job.customerId);
      dueByCustomerId.set(custKey, round2((dueByCustomerId.get(custKey) || 0) + remaining));
    }
  }

  const enrichedItems = items.map((customer) => {
    const custKey = String(customer._id);
    const due = dueByCustomerId.get(custKey) || 0;
    const unallocatedCredit = unallocatedCreditByCustomerId.get(custKey) || 0;
    const unallocatedRefunds = unallocatedRefundsByCustomerId.get(custKey) || 0;
    const rawRefundDue = refundDueByCustomerId.get(custKey) || 0;
    const refundableBalance = round2(Math.max(0, rawRefundDue - unallocatedRefunds));
    return {
      ...customer,
      balance: round2((Number(customer.openingBalance) || 0) + due - unallocatedCredit),
      refundableBalance
    };
  });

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
