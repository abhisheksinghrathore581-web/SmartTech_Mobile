const Supplier = require('../models/supplier.model');
const Purchase = require('../models/purchase.model');
const PurchaseReturn = require('../models/purchaseReturn.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

const listSuppliers = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(filter)
  ]);

  const supplierIds = items.map((s) => s._id);
  const activePurchases = supplierIds.length > 0
    ? await Purchase.find({
        tenantId: req.tenantId,
        supplierId: { $in: supplierIds },
        status: { $in: ['received', 'partially_returned', 'returned'] }
      }).lean()
    : [];

  const purchaseIds = activePurchases.map((p) => p._id);
  const [purchaseReturns, purchaseAllocations] = purchaseIds.length > 0
    ? await Promise.all([
        PurchaseReturn.find({
          tenantId: req.tenantId,
          purchaseId: { $in: purchaseIds },
          status: { $ne: 'cancelled' }
        }).lean(),
        PaymentAllocation.find({
          invoiceType: 'Purchase',
          invoiceId: { $in: purchaseIds }
        }).lean()
      ])
    : [[], []];

  const returnedByPoId = new Map();
  for (const pr of purchaseReturns) {
    const key = String(pr.purchaseId);
    returnedByPoId.set(key, round2((returnedByPoId.get(key) || 0) + pr.grandTotal));
  }

  const allocatedByPoId = new Map();
  for (const alloc of purchaseAllocations) {
    const key = String(alloc.invoiceId);
    allocatedByPoId.set(key, round2((allocatedByPoId.get(key) || 0) + alloc.allocatedAmount));
  }

  const dueBySupplierId = new Map();
  for (const po of activePurchases) {
    const retAmt = returnedByPoId.get(String(po._id)) || 0;
    const paidAmt = allocatedByPoId.get(String(po._id)) || 0;
    const remaining = Math.max(0, round2(po.grandTotal - retAmt - paidAmt));
    const supKey = String(po.supplierId);
    dueBySupplierId.set(supKey, round2((dueBySupplierId.get(supKey) || 0) + remaining));
  }

  const enrichedItems = items.map((supplier) => ({
    ...supplier,
    balance: round2((Number(supplier.openingBalance) || 0) + (dueBySupplierId.get(String(supplier._id)) || 0))
  }));

  return sendSuccess(res, {
    message: 'Suppliers retrieved.',
    data: enrichedItems,
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getSupplier = asyncHandler(async (req, res) => {
  const supplier = await findTenantRecord(Supplier, req.params.id, req.tenantId, { label: 'Supplier' });
  return sendSuccess(res, { message: 'Supplier retrieved.', data: supplier });
});

const createSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.create({
    tenantId: req.tenantId,
    name: req.body.name,
    contactPerson: req.body.contactPerson || '',
    phone: req.body.phone,
    email: req.body.email || '',
    gstin: req.body.gstin || '',
    address: req.body.address || '',
    state: req.body.state || '',
    openingBalance: req.body.openingBalance || 0,
    paymentTerms: req.body.paymentTerms || ''
  });
  return sendCreated(res, 'Supplier created successfully.', supplier);
});

const updateSupplier = asyncHandler(async (req, res) => {
  const supplier = await findTenantRecord(Supplier, req.params.id, req.tenantId, { label: 'Supplier' });
  const fields = [
    'name', 'contactPerson', 'phone', 'email', 'gstin',
    'address', 'state', 'openingBalance', 'paymentTerms'
  ];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      supplier[field] = req.body[field];
    }
  }
  await supplier.save();
  return sendSuccess(res, { message: 'Supplier updated successfully.', data: supplier });
});

const deleteSupplier = asyncHandler(async (req, res) => {
  const supplier = await findTenantRecord(Supplier, req.params.id, req.tenantId, { label: 'Supplier' });
  const purchaseCount = await Purchase.countDocuments({ tenantId: req.tenantId, supplierId: supplier._id });
  if (purchaseCount > 0) {
    throw new ApiError(409, 'Cannot delete supplier with existing purchases.');
  }

  await supplier.deleteOne();
  return sendSuccess(res, { message: 'Supplier deleted successfully.', data: { id: supplier._id } });
});

module.exports = {
  listSuppliers,
  getSupplier,
  createSupplier,
  updateSupplier,
  deleteSupplier
};
