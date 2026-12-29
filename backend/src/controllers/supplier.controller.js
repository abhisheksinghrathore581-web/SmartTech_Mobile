const Supplier = require('../models/supplier.model');
const Purchase = require('../models/purchase.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

const listSuppliers = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Suppliers retrieved.',
    data: items,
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
