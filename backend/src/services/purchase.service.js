const Purchase = require('../models/purchase.model');
const PurchaseItem = require('../models/purchaseItem.model');
const PurchaseReturn = require('../models/purchaseReturn.model');
const PurchaseReturnItem = require('../models/purchaseReturnItem.model');
const Supplier = require('../models/supplier.model');
const Product = require('../models/product.model');
const IMEI = require('../models/imei.model');
const { runInTransaction } = require('../config/database.config');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { registerImeisForPurchaseItem, resolveImeiInTenant } = require('./imei.service');
const { recordStockMovement } = require('./inventory.service');
const { recordAuditLog } = require('./auditLog.service');

function computeLineAmounts(item) {
  const quantity = Number(item.quantity);
  const unitPrice = Number(item.unitPrice);
  const discount = Number(item.discount || 0);
  const gstRate = Number(item.gstRate !== undefined ? item.gstRate : 0);

  const gross = quantity * unitPrice;
  const taxableAmount = Math.max(0, Number((gross - discount).toFixed(2)));
  const taxAmount = Number(((taxableAmount * gstRate) / 100).toFixed(2));
  const totalAmount = Number((taxableAmount + taxAmount).toFixed(2));

  return { quantity, unitPrice, discount, gstRate, taxableAmount, taxAmount, totalAmount };
}

async function createPurchase(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const supplier = await findTenantRecord(Supplier, data.supplierId, tenantId, {
      label: 'Supplier',
      session
    });

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new ApiError(400, 'Purchase must include at least one item.');
    }

    const status = data.status || 'received';
    if (status === 'returned' || status === 'partially_returned') {
      throw new ApiError(400, 'New purchase cannot be created in a returned status.');
    }

    let subtotal = 0;
    let totalTax = 0;
    const preparedItems = [];

    for (const rawItem of data.items) {
      const product = await findTenantRecord(Product, rawItem.productId, tenantId, {
        label: 'Product',
        session
      });

      const gstRate = rawItem.gstRate !== undefined ? rawItem.gstRate : product.gstRate;
      const calc = computeLineAmounts({ ...rawItem, gstRate });
      subtotal += calc.taxableAmount;
      totalTax += calc.taxAmount;

      preparedItems.push({
        product,
        calc,
        imeis: rawItem.imeis || []
      });
    }

    const headerDiscount = Number(data.discount || 0);
    subtotal = Number(subtotal.toFixed(2));
    totalTax = Number(totalTax.toFixed(2));
    const grandTotal = Math.max(0, Number((subtotal + totalTax - headerDiscount).toFixed(2)));

    const [purchase] = await Purchase.create(
      [
        {
          tenantId,
          supplierId: supplier._id,
          purchaseNumber: data.purchaseNumber,
          supplierInvoiceNumber: data.supplierInvoiceNumber || '',
          purchaseDate: data.purchaseDate || new Date(),
          subtotal,
          discount: headerDiscount,
          taxAmount: totalTax,
          grandTotal,
          status
        }
      ],
      { session }
    );

    const createdItems = [];
    for (const entry of preparedItems) {
      const [purchaseItem] = await PurchaseItem.create(
        [
          {
            purchaseId: purchase._id,
            productId: entry.product._id,
            quantity: entry.calc.quantity,
            unitPrice: entry.calc.unitPrice,
            discount: entry.calc.discount,
            gstRate: entry.calc.gstRate,
            taxableAmount: entry.calc.taxableAmount,
            taxAmount: entry.calc.taxAmount,
            totalAmount: entry.calc.totalAmount
          }
        ],
        { session }
      );

      let registeredImeis = [];
      if (status === 'received') {
        if (entry.product.trackImei) {
          registeredImeis = await registerImeisForPurchaseItem({
            tenantId,
            purchaseItem,
            product: entry.product,
            imeis: entry.imeis,
            session
          });
        }

        const updatedStock = entry.product.currentStock + entry.calc.quantity;
        entry.product.currentStock = updatedStock;
        await entry.product.save({ session });

        if (entry.product.trackImei && registeredImeis.length > 0) {
          let runningBalance = updatedStock - registeredImeis.length;
          for (const imeiDoc of registeredImeis) {
            runningBalance += 1;
            await recordStockMovement({
              tenantId,
              productId: entry.product._id,
              imeiId: imeiDoc._id,
              userId,
              referenceType: 'Purchase',
              referenceId: purchase._id,
              movementType: 'purchase_in',
              quantityIn: 1,
              quantityOut: 0,
              balanceAfter: runningBalance,
              movementDate: purchase.purchaseDate,
              session
            });
          }
        } else {
          await recordStockMovement({
            tenantId,
            productId: entry.product._id,
            imeiId: null,
            userId,
            referenceType: 'Purchase',
            referenceId: purchase._id,
            movementType: 'purchase_in',
            quantityIn: entry.calc.quantity,
            quantityOut: 0,
            balanceAfter: updatedStock,
            movementDate: purchase.purchaseDate,
            session
          });
        }
      }

      createdItems.push({
        ...purchaseItem.toObject(),
        imeis: registeredImeis
      });
    }

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'purchase',
      description: `Created purchase ${purchase.purchaseNumber} (Total: ${purchase.grandTotal})`,
      session
    });

    return {
      ...purchase.toObject(),
      items: createdItems
    };
  });
}

async function listPurchases(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-purchaseDate' });
  const filter = { tenantId };
  if (query.supplierId) filter.supplierId = query.supplierId;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Purchase.find(filter)
      .populate('supplierId', 'name phone')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Purchase.countDocuments(filter)
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
}

async function getPurchaseById(tenantId, purchaseId) {
  const purchase = await findTenantRecord(Purchase, purchaseId, tenantId, { label: 'Purchase' });
  await purchase.populate('supplierId', 'name phone gstin');

  const items = await PurchaseItem.find({ purchaseId: purchase._id })
    .populate('productId', 'name sku variant trackImei')
    .lean();

  const itemIds = items.map((i) => i._id);
  const imeis = await IMEI.find({ purchaseItemId: { $in: itemIds } }).lean();
  const imeiByItem = new Map();
  for (const imei of imeis) {
    const key = String(imei.purchaseItemId);
    if (!imeiByItem.has(key)) imeiByItem.set(key, []);
    imeiByItem.get(key).push(imei);
  }

  return {
    ...purchase.toObject(),
    items: items.map((item) => ({
      ...item,
      imeis: imeiByItem.get(String(item._id)) || []
    }))
  };
}

async function createPurchaseReturn(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const purchase = await findTenantRecord(Purchase, data.purchaseId, tenantId, {
      label: 'Purchase',
      session
    });

    if (!['received', 'partially_returned'].includes(purchase.status)) {
      throw new ApiError(400, `Cannot return a purchase with status "${purchase.status}".`);
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new ApiError(400, 'Purchase return must include at least one item.');
    }

    const originalItems = await PurchaseItem.find({ purchaseId: purchase._id }).session(session || null);
    const originalItemMap = new Map(originalItems.map((item) => [String(item._id), item]));

    // Aggregate previously returned quantities across active/completed returns for this purchase
    const priorReturnIds = await PurchaseReturn.find({
      tenantId,
      purchaseId: purchase._id,
      status: { $ne: 'cancelled' }
    })
      .distinct('_id')
      .session(session || null);

    const priorReturnItems = priorReturnIds.length > 0
      ? await PurchaseReturnItem.find({ purchaseReturnId: { $in: priorReturnIds } }).session(session || null)
      : [];

    const returnedQtyByItemId = new Map();
    for (const rItem of priorReturnItems) {
      const key = String(rItem.purchaseItemId);
      returnedQtyByItemId.set(key, (returnedQtyByItemId.get(key) || 0) + rItem.quantity);
    }

    let subtotal = 0;
    let totalTax = 0;
    const preparedReturnItems = [];

    for (const reqItem of data.items) {
      const purchaseItem = originalItemMap.get(String(reqItem.purchaseItemId));
      if (!purchaseItem) {
        throw new ApiError(400, `PurchaseItem ${reqItem.purchaseItemId} does not belong to this purchase.`);
      }

      const prevReturned = returnedQtyByItemId.get(String(purchaseItem._id)) || 0;
      const returnQty = Number(reqItem.quantity);
      const remainingQty = purchaseItem.quantity - prevReturned;

      if (returnQty > remainingQty) {
        throw new ApiError(
          400,
          `Return quantity (${returnQty}) exceeds remaining returnable quantity (${remainingQty}) for PurchaseItem ${purchaseItem._id}.`
        );
      }
      returnedQtyByItemId.set(String(purchaseItem._id), prevReturned + returnQty);

      const product = await findTenantRecord(Product, purchaseItem.productId, tenantId, {
        label: 'Product',
        session
      });

      if (product.currentStock < returnQty) {
        throw new ApiError(
          400,
          `Insufficient stock for "${product.name}" to process purchase return. Available: ${product.currentStock}.`
        );
      }

      const imeiDocs = [];
      if (product.trackImei) {
        const imeiIds = Array.isArray(reqItem.imeiIds) ? reqItem.imeiIds : [];
        if (imeiIds.length !== returnQty) {
          throw new ApiError(
            400,
            `IMEI-tracked product "${product.name}" requires ${returnQty} IMEI IDs for return.`
          );
        }
        for (const imeiId of imeiIds) {
          const { imei } = await resolveImeiInTenant(tenantId, imeiId, session);
          if (String(imei.purchaseItemId) !== String(purchaseItem._id)) {
            throw new ApiError(400, `IMEI ${imei.imeiNumber} does not belong to PurchaseItem ${purchaseItem._id}.`);
          }
          if (imei.status !== 'in_stock') {
            throw new ApiError(400, `IMEI ${imei.imeiNumber} is "${imei.status}" and cannot be returned to supplier.`);
          }
          imeiDocs.push(imei);
        }
      }

      const unitPrice = reqItem.unitPrice !== undefined ? Number(reqItem.unitPrice) : purchaseItem.unitPrice;
      const discount = reqItem.discount !== undefined ? Number(reqItem.discount) : 0;
      const gstRate = reqItem.gstRate !== undefined ? Number(reqItem.gstRate) : purchaseItem.gstRate;

      const calc = computeLineAmounts({ quantity: returnQty, unitPrice, discount, gstRate });
      subtotal += calc.taxableAmount;
      totalTax += calc.taxAmount;

      preparedReturnItems.push({
        purchaseItem,
        product,
        calc,
        imeiDocs
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    totalTax = Number(totalTax.toFixed(2));
    const grandTotal = Number((subtotal + totalTax).toFixed(2));
    const status = data.status || 'completed';

    const [purchaseReturn] = await PurchaseReturn.create(
      [
        {
          tenantId,
          purchaseId: purchase._id,
          returnNumber: data.returnNumber,
          returnDate: data.returnDate || new Date(),
          reason: data.reason,
          subtotal,
          taxAmount: totalTax,
          grandTotal,
          status
        }
      ],
      { session }
    );

    const createdItems = [];
    for (const entry of preparedReturnItems) {
      const [retItem] = await PurchaseReturnItem.create(
        [
          {
            purchaseReturnId: purchaseReturn._id,
            purchaseItemId: entry.purchaseItem._id,
            quantity: entry.calc.quantity,
            unitPrice: entry.calc.unitPrice,
            discount: entry.calc.discount,
            gstRate: entry.calc.gstRate,
            taxableAmount: entry.calc.taxableAmount,
            taxAmount: entry.calc.taxAmount,
            totalAmount: entry.calc.totalAmount
          }
        ],
        { session }
      );
      createdItems.push(retItem);

      if (status === 'completed') {
        const nextStock = entry.product.currentStock - entry.calc.quantity;
        entry.product.currentStock = nextStock;
        await entry.product.save({ session });

        if (entry.imeiDocs.length > 0) {
          let runningBalance = nextStock + entry.imeiDocs.length;
          for (const imeiDoc of entry.imeiDocs) {
            imeiDoc.status = 'returned_to_supplier';
            await imeiDoc.save({ session });

            runningBalance -= 1;
            await recordStockMovement({
              tenantId,
              productId: entry.product._id,
              imeiId: imeiDoc._id,
              userId,
              referenceType: 'PurchaseReturn',
              referenceId: purchaseReturn._id,
              movementType: 'purchase_return_out',
              quantityIn: 0,
              quantityOut: 1,
              balanceAfter: runningBalance,
              movementDate: purchaseReturn.returnDate,
              session
            });
          }
        } else {
          await recordStockMovement({
            tenantId,
            productId: entry.product._id,
            imeiId: null,
            userId,
            referenceType: 'PurchaseReturn',
            referenceId: purchaseReturn._id,
            movementType: 'purchase_return_out',
            quantityIn: 0,
            quantityOut: entry.calc.quantity,
            balanceAfter: nextStock,
            movementDate: purchaseReturn.returnDate,
            session
          });
        }
      }
    }

    if (status === 'completed') {
      const allFullyReturned = originalItems.every((item) => {
        const returned = returnedQtyByItemId.get(String(item._id)) || 0;
        return returned >= item.quantity;
      });
      purchase.status = allFullyReturned ? 'returned' : 'partially_returned';
      await purchase.save({ session });
    }

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'purchase_return',
      description: `Created purchase return ${purchaseReturn.returnNumber} for purchase ${purchase.purchaseNumber}`,
      session
    });

    return {
      ...purchaseReturn.toObject(),
      items: createdItems
    };
  });
}

async function listPurchaseReturns(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-returnDate' });
  const filter = { tenantId };
  if (query.purchaseId) filter.purchaseId = query.purchaseId;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    PurchaseReturn.find(filter)
      .populate('purchaseId', 'purchaseNumber supplierId')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    PurchaseReturn.countDocuments(filter)
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
}

async function getPurchaseReturnById(tenantId, returnId) {
  const doc = await findTenantRecord(PurchaseReturn, returnId, tenantId, { label: 'PurchaseReturn' });
  await doc.populate('purchaseId', 'purchaseNumber supplierId');
  const items = await PurchaseReturnItem.find({ purchaseReturnId: doc._id })
    .populate({
      path: 'purchaseItemId',
      populate: { path: 'productId', select: 'name sku variant' }
    })
    .lean();

  return {
    ...doc.toObject(),
    items
  };
}

module.exports = {
  createPurchase,
  listPurchases,
  getPurchaseById,
  createPurchaseReturn,
  listPurchaseReturns,
  getPurchaseReturnById
};
