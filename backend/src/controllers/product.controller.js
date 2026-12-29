const Product = require('../models/product.model');
const Brand = require('../models/brand.model');
const Category = require('../models/category.model');
const PurchaseItem = require('../models/purchaseItem.model');
const SalesItem = require('../models/salesItem.model');
const asyncHandler = require('../utils/asyncHandler.util');
const { ApiError, sendSuccess, sendCreated } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

const listProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, { defaultSort: 'name' });
  const filter = { tenantId: req.tenantId };
  if (req.query.brandId) filter.brandId = req.query.brandId;
  if (req.query.categoryId) filter.categoryId = req.query.categoryId;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  const [items, total] = await Promise.all([
    Product.find(filter)
      .populate('brandId', 'name')
      .populate('categoryId', 'name type trackImei')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter)
  ]);

  return sendSuccess(res, {
    message: 'Products retrieved.',
    data: items,
    meta: buildPaginationMeta(total, page, limit)
  });
});

const getProduct = asyncHandler(async (req, res) => {
  const product = await findTenantRecord(Product, req.params.id, req.tenantId, { label: 'Product' });
  await product.populate([
    { path: 'brandId', select: 'name' },
    { path: 'categoryId', select: 'name type trackImei' }
  ]);
  return sendSuccess(res, { message: 'Product retrieved.', data: product });
});

const createProduct = asyncHandler(async (req, res) => {
  const [brand, category] = await Promise.all([
    findTenantRecord(Brand, req.body.brandId, req.tenantId, { label: 'Brand' }),
    findTenantRecord(Category, req.body.categoryId, req.tenantId, { label: 'Category' })
  ]);

  const product = await Product.create({
    tenantId: req.tenantId,
    brandId: brand._id,
    categoryId: category._id,
    sku: req.body.sku,
    name: req.body.name,
    variant: req.body.variant || '',
    hsn: req.body.hsn !== undefined ? req.body.hsn : category.defaultHsn,
    gstRate: req.body.gstRate !== undefined ? req.body.gstRate : category.defaultGst,
    mrp: req.body.mrp,
    purchasePrice: req.body.purchasePrice,
    sellingPrice: req.body.sellingPrice,
    reorderLevel: req.body.reorderLevel || 0,
    currentStock: req.body.currentStock || 0,
    warrantyMonths: req.body.warrantyMonths !== undefined ? req.body.warrantyMonths : 12,
    trackImei: req.body.trackImei !== undefined ? req.body.trackImei : category.trackImei,
    isActive: req.body.isActive !== undefined ? req.body.isActive : true
  });

  return sendCreated(res, 'Product created successfully.', product);
});

const updateProduct = asyncHandler(async (req, res) => {
  const product = await findTenantRecord(Product, req.params.id, req.tenantId, { label: 'Product' });

  if (req.body.brandId !== undefined) {
    const brand = await findTenantRecord(Brand, req.body.brandId, req.tenantId, { label: 'Brand' });
    product.brandId = brand._id;
  }
  if (req.body.categoryId !== undefined) {
    const category = await findTenantRecord(Category, req.body.categoryId, req.tenantId, { label: 'Category' });
    product.categoryId = category._id;
  }

  const fields = [
    'sku', 'name', 'variant', 'hsn', 'gstRate', 'mrp',
    'purchasePrice', 'sellingPrice', 'reorderLevel', 'warrantyMonths', 'trackImei', 'isActive'
  ];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      product[field] = req.body[field];
    }
  }

  await product.save();
  return sendSuccess(res, { message: 'Product updated successfully.', data: product });
});

const deleteProduct = asyncHandler(async (req, res) => {
  const product = await findTenantRecord(Product, req.params.id, req.tenantId, { label: 'Product' });
  const [purchaseRefs, salesRefs] = await Promise.all([
    PurchaseItem.countDocuments({ productId: product._id }),
    SalesItem.countDocuments({ productId: product._id })
  ]);

  if (purchaseRefs > 0 || salesRefs > 0) {
    throw new ApiError(409, 'Cannot delete product referenced by purchase or sales transactions.');
  }

  await product.deleteOne();
  return sendSuccess(res, { message: 'Product deleted successfully.', data: { id: product._id } });
});

module.exports = {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct
};
