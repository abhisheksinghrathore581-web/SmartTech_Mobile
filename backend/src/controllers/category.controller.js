const Category = require('../models/category.model');
const Product = require('../models/product.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

const listCategories = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };
  if (req.query.type) {
    filter.type = req.query.type;
  }

  const [items, total] = await Promise.all([
    Category.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Category.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Categories retrieved.',
    data: items,
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getCategory = asyncHandler(async (req, res) => {
  const category = await findTenantRecord(Category, req.params.id, req.tenantId, { label: 'Category' });
  return sendSuccess(res, { message: 'Category retrieved.', data: category });
});

const createCategory = asyncHandler(async (req, res) => {
  const category = await Category.create({
    tenantId: req.tenantId,
    name: req.body.name,
    type: req.body.type || 'smartphone',
    defaultHsn: req.body.defaultHsn || '',
    defaultGst: req.body.defaultGst !== undefined ? req.body.defaultGst : 18,
    trackImei: req.body.trackImei !== undefined ? req.body.trackImei : false
  });
  return sendCreated(res, 'Category created successfully.', category);
});

const updateCategory = asyncHandler(async (req, res) => {
  const category = await findTenantRecord(Category, req.params.id, req.tenantId, { label: 'Category' });
  const fields = ['name', 'type', 'defaultHsn', 'defaultGst', 'trackImei'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      category[field] = req.body[field];
    }
  }
  await category.save();
  return sendSuccess(res, { message: 'Category updated successfully.', data: category });
});

const deleteCategory = asyncHandler(async (req, res) => {
  const category = await findTenantRecord(Category, req.params.id, req.tenantId, { label: 'Category' });
  const linkedProducts = await Product.countDocuments({ tenantId: req.tenantId, categoryId: category._id });
  if (linkedProducts > 0) {
    throw new ApiError(409, 'Cannot delete category with existing products.');
  }
  await category.deleteOne();
  return sendSuccess(res, { message: 'Category deleted successfully.', data: { id: category._id } });
});

module.exports = {
  listCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory
};
