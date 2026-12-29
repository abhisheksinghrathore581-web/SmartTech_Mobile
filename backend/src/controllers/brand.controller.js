const Brand = require('../models/brand.model');
const Product = require('../models/product.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

const listBrands = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };
  if (req.query.isActive !== undefined) {
    filter.isActive = req.query.isActive === 'true';
  }

  const [items, total] = await Promise.all([
    Brand.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Brand.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Brands retrieved.',
    data: items,
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getBrand = asyncHandler(async (req, res) => {
  const brand = await findTenantRecord(Brand, req.params.id, req.tenantId, { label: 'Brand' });
  return sendSuccess(res, { message: 'Brand retrieved.', data: brand });
});

const createBrand = asyncHandler(async (req, res) => {
  const brand = await Brand.create({
    tenantId: req.tenantId,
    name: req.body.name,
    origin: req.body.origin || '',
    supportContact: req.body.supportContact || '',
    isActive: req.body.isActive !== undefined ? req.body.isActive : true
  });
  return sendCreated(res, 'Brand created successfully.', brand);
});

const updateBrand = asyncHandler(async (req, res) => {
  const brand = await findTenantRecord(Brand, req.params.id, req.tenantId, { label: 'Brand' });
  const fields = ['name', 'origin', 'supportContact', 'isActive'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      brand[field] = req.body[field];
    }
  }
  await brand.save();
  return sendSuccess(res, { message: 'Brand updated successfully.', data: brand });
});

const deleteBrand = asyncHandler(async (req, res) => {
  const brand = await findTenantRecord(Brand, req.params.id, req.tenantId, { label: 'Brand' });
  const linkedProducts = await Product.countDocuments({ tenantId: req.tenantId, brandId: brand._id });
  if (linkedProducts > 0) {
    throw new ApiError(409, 'Cannot delete brand with existing products.');
  }
  await brand.deleteOne();
  return sendSuccess(res, { message: 'Brand deleted successfully.', data: { id: brand._id } });
});

module.exports = {
  listBrands,
  getBrand,
  createBrand,
  updateBrand,
  deleteBrand
};
