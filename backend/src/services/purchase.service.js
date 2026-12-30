const Purchase = require('../models/purchase.model');
const PurchaseItem = require('../models/purchaseItem.model');
const PurchaseReturn = require('../models/purchaseReturn.model');
const PurchaseReturnItem = require('../models/purchaseReturnItem.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
const Supplier = require('../models/supplier.model');
const Product = require('../models/product.model');
const IMEI = require('../models/imei.model');
const StockMovement = require('../models/stockMovement.model');
const { runInTransaction } = require('../config/database.config');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { registerImeisForPurchaseItem, resolveImeiInTenant } = require('./imei.service');
const { recordStockMovement } = require('./inventory.service');
const { recordAuditLog } = require('./auditLog.service');

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

async function recordPurchaseInMovements({
  tenantId,
  userId,
  purchase,
  product,
  quantity,
  updatedStock,
  registeredImeis,
  session
}) {
  if (product.trackImei && registeredImeis.length > 0) {
    let runningBalance = updatedStock - registeredImeis.length;
    const movementDocs = registeredImeis.map((imeiDoc) => {
      runningBalance += 1;
      return {
        tenantId,
        productId: product._id,
        imeiId: imeiDoc._id,
        userId,
        referenceType: 'Purchase',
        referenceId: purchase._id,
        movementType: 'purchase_in',
        quantityIn: 1,
        quantityOut: 0,
        balanceAfter: runningBalance,
        movementDate: purchase.purchaseDate || new Date()
      };
    });
    await StockMovement.insertMany(movementDocs, { session });
    return;
  }

  await recordStockMovement({
    tenantId,
    productId: product._id,
    imeiId: null,
    userId,
    referenceType: 'Purchase',
    referenceId: purchase._id,
    movementType: 'purchase_in',
    quantityIn: quantity,
    quantityOut: 0,
    balanceAfter: updatedStock,
    movementDate: purchase.purchaseDate,
    session
  });
}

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

async function preparePurchaseItems(tenantId, items, session = null) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(400, 'Purchase must include at least one item.');
  }

  let subtotal = 0;
  let totalTax = 0;
  const preparedItems = [];

  for (const rawItem of items) {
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

  return {
    preparedItems,
    subtotal: Number(subtotal.toFixed(2)),
    totalTax: Number(totalTax.toFixed(2))
  };
}

async function persistPurchaseItems({ tenantId, userId, purchase, preparedItems, status, session }) {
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

      await recordPurchaseInMovements({
        tenantId,
        userId,
        purchase,
        product: entry.product,
        quantity: entry.calc.quantity,
        updatedStock,
        registeredImeis,
        session
      });
    }

    createdItems.push({
      ...purchaseItem.toObject(),
      imeis: registeredImeis
    });
  }

  return createdItems;
}

async function computePurchaseFinancialMaps(tenantId, purchaseIds) {
  if (!purchaseIds.length) {
    return {
      returnedByPoId: new Map(),
      paidByPoId: new Map(),
      refundedByPoId: new Map(),
      refundedByReturnId: new Map()
    };
  }

  const [purchaseReturns, purchaseAllocations] = await Promise.all([
    PurchaseReturn.find({
      tenantId,
      purchaseId: { $in: purchaseIds },
      status: { $ne: 'cancelled' }
    }).lean(),
    PaymentAllocation.find({
      invoiceType: 'Purchase',
      invoiceId: { $in: purchaseIds }
    }).lean()
  ]);

  const returnedByPoId = new Map();
  const returnToPoId = new Map();
  const purchaseReturnIds = [];
  for (const pr of purchaseReturns) {
    const poKey = String(pr.purchaseId);
    const prKey = String(pr._id);
    returnedByPoId.set(poKey, round2((returnedByPoId.get(poKey) || 0) + pr.grandTotal));
    returnToPoId.set(prKey, poKey);
    purchaseReturnIds.push(pr._id);
  }

  const paidByPoId = new Map();
  for (const alloc of purchaseAllocations) {
    const key = String(alloc.invoiceId);
    paidByPoId.set(key, round2((paidByPoId.get(key) || 0) + alloc.allocatedAmount));
  }

  const returnRefundAllocations = purchaseReturnIds.length > 0
    ? await PaymentAllocation.find({
        invoiceType: 'PurchaseReturn',
        invoiceId: { $in: purchaseReturnIds }
      }).lean()
    : [];

  const refundedByReturnId = new Map();
  const refundedByPoId = new Map();
  for (const alloc of returnRefundAllocations) {
    const prKey = String(alloc.invoiceId);
    refundedByReturnId.set(prKey, round2((refundedByReturnId.get(prKey) || 0) + alloc.allocatedAmount));
    const poKey = returnToPoId.get(prKey);
    if (poKey) {
      refundedByPoId.set(poKey, round2((refundedByPoId.get(poKey) || 0) + alloc.allocatedAmount));
    }
  }

  return { returnedByPoId, paidByPoId, refundedByPoId, refundedByReturnId };
}

function attachPurchaseSummary(po, returnedAmount, paidAmount, refundedAmount = 0) {
  const isInactive = ['cancelled', 'draft'].includes(po.status);
  const netPayable = Math.max(0, round2((po.grandTotal || 0) - returnedAmount));
  const netPaidAmount = Math.max(0, round2(paidAmount - refundedAmount));
  const balanceAmount = isInactive ? 0 : Math.max(0, round2(netPayable - netPaidAmount));
  const refundableAmount = isInactive ? 0 : Math.max(0, round2(paidAmount - netPayable - refundedAmount));
  let paymentStatus = 'unpaid';
  if (!isInactive) {
    if (balanceAmount <= 0) {
      paymentStatus = 'paid';
    } else if (netPaidAmount > 0) {
      paymentStatus = 'partial';
    }
  }

  return {
    ...po,
    supplierName: po.supplierId?.name || '',
    supplierState: po.supplierId?.state || '',
    returnedAmount: round2(returnedAmount),
    paidAmount: netPaidAmount,
    refundedAmount: round2(refundedAmount),
    balanceAmount,
    refundableAmount,
    paymentStatus
  };
}

async function createPurchase(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const supplier = await findTenantRecord(Supplier, data.supplierId, tenantId, {
      label: 'Supplier',
      session
    });

    const status = data.status || 'received';
    if (status === 'returned' || status === 'partially_returned') {
      throw new ApiError(400, 'New purchase cannot be created in a returned status.');
    }

    const { preparedItems, subtotal, totalTax } = await preparePurchaseItems(tenantId, data.items, session);
    const headerDiscount = Number(data.discount || 0);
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

    const createdItems = await persistPurchaseItems({
      tenantId,
      userId,
      purchase,
      preparedItems,
      status,
      session
    });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'purchase',
      description: `Created purchase ${purchase.purchaseNumber} (Total: ${purchase.grandTotal}, Status: ${purchase.status})`,
      session
    });

    return {
      ...purchase.toObject(),
      items: createdItems
    };
  });
}

async function updatePurchase(tenantId, userId, purchaseId, data) {
  return runInTransaction(async (session) => {
    const purchase = await findTenantRecord(Purchase, purchaseId, tenantId, {
      label: 'Purchase',
      session
    });

    if (purchase.status !== 'draft') {
      throw new ApiError(400, 'Only draft purchases can be edited.');
    }

    const nextStatus = data.status || purchase.status;
    if (!['draft', 'received'].includes(nextStatus)) {
      throw new ApiError(400, 'Draft purchase status can only be set to draft or received.');
    }

    if (data.supplierId) {
      await findTenantRecord(Supplier, data.supplierId, tenantId, { label: 'Supplier', session });
      purchase.supplierId = data.supplierId;
    }
    if (data.purchaseNumber !== undefined) purchase.purchaseNumber = data.purchaseNumber;
    if (data.supplierInvoiceNumber !== undefined) purchase.supplierInvoiceNumber = data.supplierInvoiceNumber;
    if (data.purchaseDate !== undefined) purchase.purchaseDate = data.purchaseDate;

    let createdItems = [];
    if (Array.isArray(data.items)) {
      const { preparedItems, subtotal, totalTax } = await preparePurchaseItems(tenantId, data.items, session);
      const headerDiscount = data.discount !== undefined ? Number(data.discount) : purchase.discount;
      purchase.subtotal = subtotal;
      purchase.discount = headerDiscount;
      purchase.taxAmount = totalTax;
      purchase.grandTotal = Math.max(0, Number((subtotal + totalTax - headerDiscount).toFixed(2)));
      purchase.status = nextStatus;
      await purchase.save({ session });

      await PurchaseItem.deleteMany({ purchaseId: purchase._id }).session(session || null);
      createdItems = await persistPurchaseItems({
        tenantId,
        userId,
        purchase,
        preparedItems,
        status: nextStatus,
        session
      });
    } else {
      const existingItems = await PurchaseItem.find({ purchaseId: purchase._id }).session(session || null);
      if (data.discount !== undefined) {
        const headerDiscount = Number(data.discount);
        purchase.discount = headerDiscount;
        purchase.grandTotal = Math.max(0, Number((purchase.subtotal + purchase.taxAmount - headerDiscount).toFixed(2)));
      }
      purchase.status = nextStatus;
      await purchase.save({ session });

      if (nextStatus === 'received') {
        const imeisByProduct = data.imeisByProduct || {};
        for (const item of existingItems) {
          const product = await findTenantRecord(Product, item.productId, tenantId, { label: 'Product', session });
          let registeredImeis = [];
          if (product.trackImei) {
            registeredImeis = await registerImeisForPurchaseItem({
              tenantId,
              purchaseItem: item,
              product,
              imeis: imeisByProduct[String(item.productId)] || [],
              session
            });
          }
          const updatedStock = product.currentStock + item.quantity;
          product.currentStock = updatedStock;
          await product.save({ session });

          await recordPurchaseInMovements({
            tenantId,
            userId,
            purchase,
            product,
            quantity: item.quantity,
            updatedStock,
            registeredImeis,
            session
          });
          createdItems.push({ ...item.toObject(), imeis: registeredImeis });
        }
      } else {
        createdItems = existingItems.map((it) => ({ ...it.toObject(), imeis: [] }));
      }
    }

    await recordAuditLog({
      tenantId,
      userId,
      action: 'UPDATE',
      module: 'purchase',
      description: `Updated purchase ${purchase.purchaseNumber} (Status: ${purchase.status})`,
      session
    });

    return {
      ...purchase.toObject(),
      items: createdItems
    };
  });
}

async function cancelPurchase(tenantId, userId, purchaseId) {
  return runInTransaction(async (session) => {
    const purchase = await findTenantRecord(Purchase, purchaseId, tenantId, {
      label: 'Purchase',
      session
    });

    if (purchase.status === 'cancelled') {
      throw new ApiError(400, 'Purchase is already cancelled.');
    }

    if (['partially_returned', 'returned'].includes(purchase.status)) {
      throw new ApiError(409, 'Cannot cancel a purchase that has purchase returns.');
    }

    const [returnCount, allocationCount] = await Promise.all([
      PurchaseReturn.countDocuments({
        tenantId,
        purchaseId: purchase._id,
        status: { $ne: 'cancelled' }
      }).session(session || null),
      PaymentAllocation.countDocuments({
        invoiceType: 'Purchase',
        invoiceId: purchase._id
      }).session(session || null)
    ]);

    if (returnCount > 0 || allocationCount > 0) {
      throw new ApiError(409, 'Cannot cancel a purchase with existing returns or allocated payments.');
    }

    if (purchase.status === 'received') {
      const items = await PurchaseItem.find({ purchaseId: purchase._id }).session(session || null);
      for (const item of items) {
        const product = await findTenantRecord(Product, item.productId, tenantId, {
          label: 'Product',
          session
        });

        const imeis = await IMEI.find({ purchaseItemId: item._id }).session(session || null);
        if (product.trackImei) {
          const nonStock = imeis.find((im) => im.status !== 'in_stock');
          if (nonStock) {
            throw new ApiError(
              409,
              `Cannot cancel purchase because IMEI ${nonStock.imeiNumber} is currently "${nonStock.status}".`
            );
          }
        }

        if (product.currentStock < item.quantity) {
          throw new ApiError(
            409,
            `Insufficient stock for "${product.name}" to cancel this purchase. Available: ${product.currentStock}.`
          );
        }

        const nextStock = product.currentStock - item.quantity;
        product.currentStock = nextStock;
        await product.save({ session });

        if (imeis.length > 0) {
          let runningBalance = nextStock + imeis.length;
          for (const imeiDoc of imeis) {
            imeiDoc.status = 'returned_to_supplier';
            await imeiDoc.save({ session });

            runningBalance -= 1;
            await recordStockMovement({
              tenantId,
              productId: product._id,
              imeiId: imeiDoc._id,
              userId,
              referenceType: 'Purchase',
              referenceId: purchase._id,
              movementType: 'adjustment_out',
              quantityIn: 0,
              quantityOut: 1,
              balanceAfter: runningBalance,
              movementDate: new Date(),
              session
            });
          }
        } else {
          await recordStockMovement({
            tenantId,
            productId: product._id,
            imeiId: null,
            userId,
            referenceType: 'Purchase',
            referenceId: purchase._id,
            movementType: 'adjustment_out',
            quantityIn: 0,
            quantityOut: item.quantity,
            balanceAfter: nextStock,
            movementDate: new Date(),
            session
          });
        }
      }
    }

    purchase.status = 'cancelled';
    await purchase.save({ session });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CANCEL',
      module: 'purchase',
      description: `Cancelled purchase ${purchase.purchaseNumber}`,
      session
    });

    return purchase.toObject();
  });
}

async function listPurchases(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-purchaseDate' });
  const filter = { tenantId };
  if (query.supplierId) filter.supplierId = query.supplierId;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Purchase.find(filter)
      .populate('supplierId', 'name phone state gstin')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Purchase.countDocuments(filter)
  ]);

  const { returnedByPoId, paidByPoId, refundedByPoId } = await computePurchaseFinancialMaps(
    tenantId,
    items.map((po) => po._id)
  );

  const enrichedItems = items.map((po) =>
    attachPurchaseSummary(
      po,
      returnedByPoId.get(String(po._id)) || 0,
      paidByPoId.get(String(po._id)) || 0,
      refundedByPoId.get(String(po._id)) || 0
    )
  );

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getPurchaseById(tenantId, purchaseId) {
  const purchase = await findTenantRecord(Purchase, purchaseId, tenantId, { label: 'Purchase' });
  await purchase.populate('supplierId', 'name phone state gstin');

  const items = await PurchaseItem.find({ purchaseId: purchase._id })
    .populate('productId', 'name sku variant hsn trackImei')
    .lean();

  const itemIds = items.map((i) => i._id);
  const [imeis, priorReturnIds, financialMaps] = await Promise.all([
    IMEI.find({ purchaseItemId: { $in: itemIds } }).lean(),
    PurchaseReturn.find({
      tenantId,
      purchaseId: purchase._id,
      status: { $ne: 'cancelled' }
    }).distinct('_id'),
    computePurchaseFinancialMaps(tenantId, [purchase._id])
  ]);

  const priorReturnItems = priorReturnIds.length > 0
    ? await PurchaseReturnItem.find({ purchaseReturnId: { $in: priorReturnIds } }).lean()
    : [];

  const returnedQtyByItemId = new Map();
  for (const rItem of priorReturnItems) {
    const key = String(rItem.purchaseItemId);
    returnedQtyByItemId.set(key, (returnedQtyByItemId.get(key) || 0) + rItem.quantity);
  }

  const imeiByItem = new Map();
  for (const imei of imeis) {
    const key = String(imei.purchaseItemId);
    if (!imeiByItem.has(key)) imeiByItem.set(key, []);
    imeiByItem.get(key).push(imei);
  }

  const poObj = purchase.toObject();
  const enrichedSummary = attachPurchaseSummary(
    poObj,
    financialMaps.returnedByPoId.get(String(purchase._id)) || 0,
    financialMaps.paidByPoId.get(String(purchase._id)) || 0,
    financialMaps.refundedByPoId.get(String(purchase._id)) || 0
  );

  return {
    ...enrichedSummary,
    items: items.map((item) => {
      const returnedQuantity = returnedQtyByItemId.get(String(item._id)) || 0;
      return {
        ...item,
        returnedQuantity,
        remainingQuantity: Math.max(0, item.quantity - returnedQuantity),
        imeis: imeiByItem.get(String(item._id)) || []
      };
    })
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
      .populate({
        path: 'purchaseId',
        select: 'purchaseNumber supplierId grandTotal status',
        populate: { path: 'supplierId', select: 'name state' }
      })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    PurchaseReturn.countDocuments(filter)
  ]);

  const poIds = [...new Set(items.map((r) => r.purchaseId?._id).filter(Boolean))];
  const { returnedByPoId, paidByPoId, refundedByPoId, refundedByReturnId } =
    await computePurchaseFinancialMaps(tenantId, poIds);

  const enrichedItems = items.map((ret) => {
    const poKey = String(ret.purchaseId?._id || ret.purchaseId || '');
    const prKey = String(ret._id);
    const poGrandTotal = Number(ret.purchaseId?.grandTotal || 0);
    const poReturned = returnedByPoId.get(poKey) || 0;
    const poPaid = paidByPoId.get(poKey) || 0;
    const poRefunded = refundedByPoId.get(poKey) || 0;
    const poNetPayable = Math.max(0, round2(poGrandTotal - poReturned));
    const poOverpaidRemaining = Math.max(0, round2(poPaid - poNetPayable - poRefunded));
    const refundedAmount = refundedByReturnId.get(prKey) || 0;
    const unrefundedReturn = Math.max(0, round2(Number(ret.grandTotal || 0) - refundedAmount));
    const refundableAmount = ret.status === 'cancelled' ? 0 : round2(Math.min(unrefundedReturn, poOverpaidRemaining));

    return {
      ...ret,
      purchaseNumber: ret.purchaseId?.purchaseNumber || '',
      supplierId: ret.purchaseId?.supplierId?._id ? String(ret.purchaseId.supplierId._id) : '',
      supplierName: ret.purchaseId?.supplierId?.name || '',
      supplierState: ret.purchaseId?.supplierId?.state || '',
      refundedAmount: round2(refundedAmount),
      refundableAmount
    };
  });

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getPurchaseReturnById(tenantId, returnId) {
  const doc = await findTenantRecord(PurchaseReturn, returnId, tenantId, { label: 'PurchaseReturn' });
  await doc.populate({
    path: 'purchaseId',
    select: 'purchaseNumber supplierId grandTotal status',
    populate: { path: 'supplierId', select: 'name state' }
  });
  const items = await PurchaseReturnItem.find({ purchaseReturnId: doc._id })
    .populate({
      path: 'purchaseItemId',
      populate: { path: 'productId', select: 'name sku variant' }
    })
    .lean();

  const poKey = String(doc.purchaseId?._id || doc.purchaseId || '');
  const { returnedByPoId, paidByPoId, refundedByPoId, refundedByReturnId } =
    await computePurchaseFinancialMaps(tenantId, poKey ? [doc.purchaseId._id] : []);
  const poNetPayable = Math.max(0, round2(Number(doc.purchaseId?.grandTotal || 0) - (returnedByPoId.get(poKey) || 0)));
  const poOverpaidRemaining = Math.max(
    0,
    round2((paidByPoId.get(poKey) || 0) - poNetPayable - (refundedByPoId.get(poKey) || 0))
  );
  const refundedAmount = refundedByReturnId.get(String(doc._id)) || 0;
  const refundableAmount =
    doc.status === 'cancelled'
      ? 0
      : round2(Math.min(Math.max(0, round2(Number(doc.grandTotal || 0) - refundedAmount)), poOverpaidRemaining));

  return {
    ...doc.toObject(),
    purchaseNumber: doc.purchaseId?.purchaseNumber || '',
    supplierId: doc.purchaseId?.supplierId?._id ? String(doc.purchaseId.supplierId._id) : '',
    supplierName: doc.purchaseId?.supplierId?.name || '',
    refundedAmount: round2(refundedAmount),
    refundableAmount,
    items
  };
}

module.exports = {
  createPurchase,
  updatePurchase,
  cancelPurchase,
  listPurchases,
  getPurchaseById,
  createPurchaseReturn,
  listPurchaseReturns,
  getPurchaseReturnById
};
