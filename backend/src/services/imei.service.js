const IMEI = require('../models/imei.model');
const PurchaseItem = require('../models/purchaseItem.model');
const Purchase = require('../models/purchase.model');
const Product = require('../models/product.model');
const SalesItemIMEI = require('../models/salesItemIMEI.model');
const { ApiError } = require('../utils/apiResponse.util');
const { assertValidObjectId } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

/**
 * Resolve an IMEI and verify its PurchaseItem -> Purchase belongs to the active tenant.
 * Returns { imei, purchaseItem, purchase, product }.
 */
async function resolveImeiInTenant(tenantId, imeiId, session = null) {
  const validImeiId = assertValidObjectId(imeiId, 'IMEI ID');
  const imei = await IMEI.findById(validImeiId).session(session || null);
  if (!imei) {
    throw new ApiError(404, 'IMEI record not found.');
  }

  const purchaseItem = await PurchaseItem.findById(imei.purchaseItemId).session(session || null);
  if (!purchaseItem) {
    throw new ApiError(404, 'Associated PurchaseItem for IMEI not found.');
  }

  const [purchase, product] = await Promise.all([
    Purchase.findById(purchaseItem.purchaseId).session(session || null),
    Product.findById(purchaseItem.productId).session(session || null)
  ]);

  if (!purchase || String(purchase.tenantId) !== String(tenantId)) {
    throw new ApiError(403, 'IMEI does not belong to the active tenant.');
  }

  return { imei, purchaseItem, purchase, product };
}

/**
 * Register IMEI records for a purchase item.
 */
async function registerImeisForPurchaseItem({ tenantId, purchaseItem, product, imeis, session = null }) {
  if (!Array.isArray(imeis) || imeis.length !== purchaseItem.quantity) {
    throw new ApiError(
      400,
      `IMEI-tracked product "${product.name}" requires exactly ${purchaseItem.quantity} IMEI entries.`
    );
  }

  const purchase = await Purchase.findById(purchaseItem.purchaseId).session(session || null);
  if (!purchase || String(purchase.tenantId) !== String(tenantId)) {
    throw new ApiError(403, 'PurchaseItem does not belong to the active tenant.');
  }

  const normalizedNumbers = imeis.map((entry) =>
    typeof entry === 'string' ? entry.trim() : String(entry.imeiNumber || '').trim()
  );

  if (normalizedNumbers.some((num) => !num)) {
    throw new ApiError(400, 'All IMEI numbers must be non-empty.');
  }

  if (new Set(normalizedNumbers).size !== normalizedNumbers.length) {
    throw new ApiError(400, 'Duplicate IMEI numbers detected in the same request.');
  }

  const existing = await IMEI.find({ imeiNumber: { $in: normalizedNumbers } })
    .select('imeiNumber')
    .session(session || null)
    .lean();

  if (existing.length > 0) {
    throw new ApiError(
      409,
      `IMEI number(s) already registered: ${existing.map((e) => e.imeiNumber).join(', ')}.`
    );
  }

  const docs = imeis.map((entry) => {
    const imeiNumber = typeof entry === 'string' ? entry.trim() : String(entry.imeiNumber).trim();
    const serialNumber = typeof entry === 'object' && entry.serialNumber
      ? String(entry.serialNumber).trim()
      : '';

    return {
      purchaseItemId: purchaseItem._id,
      imeiNumber,
      serialNumber,
      status: 'in_stock',
      registeredAt: new Date()
    };
  });

  return IMEI.insertMany(docs, { session });
}

/**
 * List IMEIs scoped strictly to the active tenant via Purchase -> PurchaseItem.
 */
async function listImeis(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query);

  const tenantPurchaseIds = await Purchase.find({ tenantId }).distinct('_id');
  const itemFilter = { purchaseId: { $in: tenantPurchaseIds } };
  if (query.productId) {
    itemFilter.productId = assertValidObjectId(query.productId, 'Product ID');
  }
  const purchaseItemIds = await PurchaseItem.find(itemFilter).distinct('_id');

  const filter = { purchaseItemId: { $in: purchaseItemIds } };
  if (query.status) {
    filter.status = query.status;
  }
  if (query.search) {
    const regex = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [{ imeiNumber: regex }, { serialNumber: regex }];
  }

  const [items, total] = await Promise.all([
    IMEI.find(filter)
      .populate({
        path: 'purchaseItemId',
        select: 'purchaseId productId unitPrice',
        populate: [
          { path: 'productId', select: 'name sku variant warrantyMonths' },
          {
            path: 'purchaseId',
            select: 'purchaseNumber purchaseDate supplierId',
            populate: { path: 'supplierId', select: 'name' }
          }
        ]
      })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    IMEI.countDocuments(filter)
  ]);

  const imeiIds = items.map((i) => i._id);
  const saleLinks = imeiIds.length > 0
    ? await SalesItemIMEI.find({ imeiId: { $in: imeiIds } })
        .populate({
          path: 'salesItemId',
          select: 'salesId',
          populate: {
            path: 'salesId',
            select: 'invoiceNumber invoiceDate customerId status',
            populate: { path: 'customerId', select: 'name' }
          }
        })
        .sort({ createdAt: -1 })
        .lean()
    : [];

  const saleByImeiId = new Map();
  for (const link of saleLinks) {
    const key = String(link.imeiId);
    const sale = link.salesItemId?.salesId;
    if (!saleByImeiId.has(key) && sale && sale.status !== 'cancelled') {
      saleByImeiId.set(key, sale);
    }
  }

  const enrichedItems = items.map((item) => {
    const product = item.purchaseItemId?.productId;
    const purchase = item.purchaseItemId?.purchaseId;
    const sale =
      item.status !== 'in_stock' && item.status !== 'returned_to_supplier'
        ? saleByImeiId.get(String(item._id))
        : null;

    let warrantyExpiry = null;
    const months = Number(product?.warrantyMonths) || 0;
    if (sale?.invoiceDate && months > 0) {
      const d = new Date(sale.invoiceDate);
      d.setMonth(d.getMonth() + months);
      warrantyExpiry = d.toISOString();
    }

    return {
      ...item,
      productId: product?._id ? String(product._id) : '',
      productName: product?.name || '',
      sku: product?.sku || '',
      variant: product?.variant || '',
      purchaseNumber: purchase?.purchaseNumber || '',
      purchaseDate: purchase?.purchaseDate || null,
      supplierName: purchase?.supplierId?.name || '',
      invoiceNumber: sale?.invoiceNumber || '',
      saleDate: sale?.invoiceDate || null,
      customerId: sale?.customerId?._id ? String(sale.customerId._id) : '',
      customerName: sale?.customerId?.name || '',
      warrantyExpiry
    };
  });

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getImeiById(tenantId, imeiId) {
  const { imei, purchaseItem, purchase, product } = await resolveImeiInTenant(tenantId, imeiId);
  return {
    ...imei.toObject(),
    purchaseItem: {
      _id: purchaseItem._id,
      purchaseId: purchase._id,
      purchaseNumber: purchase.purchaseNumber,
      product
    }
  };
}

async function createImei(tenantId, data) {
  const validPurchaseItemId = assertValidObjectId(data.purchaseItemId, 'PurchaseItem ID');
  const purchaseItem = await PurchaseItem.findById(validPurchaseItemId);
  if (!purchaseItem) {
    throw new ApiError(404, 'PurchaseItem not found.');
  }

  const [purchase, product] = await Promise.all([
    Purchase.findById(purchaseItem.purchaseId),
    Product.findById(purchaseItem.productId)
  ]);

  if (!purchase || String(purchase.tenantId) !== String(tenantId)) {
    throw new ApiError(403, 'PurchaseItem does not belong to the active tenant.');
  }

  if (!product || !product.trackImei) {
    throw new ApiError(400, 'IMEIs can only be registered for IMEI-tracked products.');
  }

  const existingCount = await IMEI.countDocuments({ purchaseItemId: purchaseItem._id });
  if (existingCount >= purchaseItem.quantity) {
    throw new ApiError(400, 'All units for this PurchaseItem already have registered IMEIs.');
  }

  return IMEI.create({
    purchaseItemId: purchaseItem._id,
    imeiNumber: data.imeiNumber,
    serialNumber: data.serialNumber || '',
    status: data.status || 'in_stock'
  });
}

async function updateImei(tenantId, imeiId, data) {
  const { imei } = await resolveImeiInTenant(tenantId, imeiId);
  if (data.serialNumber !== undefined) imei.serialNumber = data.serialNumber;
  if (data.status !== undefined) imei.status = data.status;
  await imei.save();
  return imei;
}

module.exports = {
  resolveImeiInTenant,
  registerImeisForPurchaseItem,
  listImeis,
  getImeiById,
  createImei,
  updateImei
};
