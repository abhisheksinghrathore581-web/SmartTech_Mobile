const StockAdjustment = require('../models/stockAdjustment.model');
const StockMovement = require('../models/stockMovement.model');
const Product = require('../models/product.model');
const Purchase = require('../models/purchase.model');
const PurchaseReturn = require('../models/purchaseReturn.model');
const Sales = require('../models/sales.model');
const SalesReturn = require('../models/salesReturn.model');
const { runInTransaction } = require('../config/database.config');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { resolveImeiInTenant } = require('./imei.service');
const { recordAuditLog } = require('./auditLog.service');

const REFERENCE_MODEL_MAP = {
  Purchase,
  PurchaseReturn,
  Sales,
  SalesReturn,
  StockAdjustment
};

/**
 * Validate polymorphic referenceType + referenceId belongs to the tenant and record StockMovement.
 */
async function recordStockMovement({
  tenantId,
  productId,
  imeiId = null,
  userId,
  referenceType,
  referenceId,
  movementType,
  quantityIn = 0,
  quantityOut = 0,
  balanceAfter,
  movementDate = new Date(),
  session = null
}) {
  const ReferenceModel = REFERENCE_MODEL_MAP[referenceType];
  if (!ReferenceModel) {
    throw new ApiError(400, `Unsupported stock movement referenceType: ${referenceType}.`);
  }

  await findTenantRecord(ReferenceModel, referenceId, tenantId, {
    label: referenceType,
    session
  });

  if (imeiId) {
    await resolveImeiInTenant(tenantId, imeiId, session);
  }

  const payload = {
    tenantId,
    productId,
    imeiId,
    userId,
    referenceType,
    referenceId,
    movementType,
    quantityIn,
    quantityOut,
    balanceAfter,
    movementDate
  };

  if (session) {
    const [doc] = await StockMovement.create([payload], { session });
    return doc;
  }

  return StockMovement.create(payload);
}

async function createStockAdjustment(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const product = await findTenantRecord(Product, data.productId, tenantId, {
      label: 'Product',
      session
    });

    const isAddition = data.adjustmentType === 'increase' || data.adjustmentType === 'opening';
    const quantity = Number(data.quantity);
    const status = data.status || 'approved';

    if (product.trackImei && status === 'approved') {
      if (data.imeiId) {
        const { imei, purchaseItem } = await resolveImeiInTenant(tenantId, data.imeiId, session);
        if (String(purchaseItem.productId) !== String(product._id)) {
          throw new ApiError(400, 'IMEI does not belong to the selected product.');
        }
        if (!isAddition && quantity !== 1) {
          throw new ApiError(400, 'IMEI-linked stock adjustment must have quantity 1 per IMEI.');
        }
        if (!isAddition) {
          if (imei.status !== 'in_stock') {
            throw new ApiError(400, `IMEI ${imei.imeiNumber} is currently ${imei.status} and cannot be deducted.`);
          }
          imei.status = data.adjustmentType === 'damage' ? 'damaged' : 'in_stock';
          await imei.save({ session });
        }
      }
    }

    let nextBalance = product.currentStock;
    if (status === 'approved') {
      if (isAddition) {
        nextBalance = product.currentStock + quantity;
      } else {
        if (product.currentStock < quantity) {
          throw new ApiError(
            400,
            `Insufficient stock for "${product.name}". Available: ${product.currentStock}, requested deduction: ${quantity}.`
          );
        }
        nextBalance = product.currentStock - quantity;
      }
    }

    const [adjustment] = await StockAdjustment.create(
      [
        {
          tenantId,
          productId: product._id,
          userId,
          adjustmentNumber: data.adjustmentNumber,
          adjustmentType: data.adjustmentType,
          quantity,
          reason: data.reason,
          adjustmentDate: data.adjustmentDate || new Date(),
          status
        }
      ],
      { session }
    );

    if (status === 'approved') {
      product.currentStock = nextBalance;
      await product.save({ session });

      await recordStockMovement({
        tenantId,
        productId: product._id,
        imeiId: data.imeiId || null,
        userId,
        referenceType: 'StockAdjustment',
        referenceId: adjustment._id,
        movementType: isAddition ? 'adjustment_in' : 'adjustment_out',
        quantityIn: isAddition ? quantity : 0,
        quantityOut: isAddition ? 0 : quantity,
        balanceAfter: nextBalance,
        movementDate: adjustment.adjustmentDate,
        session
      });
    }

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'stock_adjustment',
      description: `Created stock adjustment ${adjustment.adjustmentNumber} (${adjustment.adjustmentType} ${quantity})`,
      session
    });

    return adjustment;
  });
}

async function listStockAdjustments(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-adjustmentDate' });
  const filter = { tenantId };
  if (query.productId) filter.productId = query.productId;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    StockAdjustment.find(filter)
      .populate('productId', 'name sku variant currentStock')
      .populate('userId', 'email')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    StockAdjustment.countDocuments(filter)
  ]);

  const adjIds = items.map((a) => a._id);
  const movements = adjIds.length > 0
    ? await StockMovement.find({
        tenantId,
        referenceType: 'StockAdjustment',
        referenceId: { $in: adjIds }
      }).lean()
    : [];

  const movementByAdjId = new Map(movements.map((m) => [String(m.referenceId), m]));

  const enrichedItems = items.map((adj) => {
    const isAddition = adj.adjustmentType === 'increase' || adj.adjustmentType === 'opening';
    const delta = isAddition ? adj.quantity : -adj.quantity;
    const movement = movementByAdjId.get(String(adj._id));
    const newQty = movement ? movement.balanceAfter : adj.productId?.currentStock ?? null;
    const previousQty =
      movement && newQty !== null
        ? (isAddition ? newQty - adj.quantity : newQty + adj.quantity)
        : null;

    return {
      ...adj,
      productName: adj.productId?.name || '',
      variant: adj.productId?.variant || '',
      delta,
      previousQty,
      newQty,
      userName: adj.userId?.email || ''
    };
  });

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getStockAdjustmentById(tenantId, id) {
  const doc = await findTenantRecord(StockAdjustment, id, tenantId, { label: 'StockAdjustment' });
  await doc.populate([
    { path: 'productId', select: 'name sku variant currentStock' },
    { path: 'userId', select: 'email' }
  ]);
  return doc;
}

async function listStockMovements(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-movementDate' });
  const filter = { tenantId };
  if (query.productId) filter.productId = query.productId;
  if (query.referenceType) filter.referenceType = query.referenceType;
  if (query.movementType) filter.movementType = query.movementType;

  const [items, total] = await Promise.all([
    StockMovement.find(filter)
      .populate('productId', 'name sku variant')
      .populate('imeiId', 'imeiNumber serialNumber status')
      .populate('userId', 'email')
      .populate('referenceId')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    StockMovement.countDocuments(filter)
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
}

module.exports = {
  recordStockMovement,
  createStockAdjustment,
  listStockAdjustments,
  getStockAdjustmentById,
  listStockMovements
};
