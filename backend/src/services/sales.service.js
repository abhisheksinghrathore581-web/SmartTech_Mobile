const Sales = require('../models/sales.model');
const SalesItem = require('../models/salesItem.model');
const SalesItemIMEI = require('../models/salesItemIMEI.model');
const SalesReturn = require('../models/salesReturn.model');
const SalesReturnItem = require('../models/salesReturnItem.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
const ServiceJob = require('../models/serviceJob.model');
const Customer = require('../models/customer.model');
const Product = require('../models/product.model');
const { runInTransaction } = require('../config/database.config');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { resolveImeiInTenant } = require('./imei.service');
const { recordStockMovement } = require('./inventory.service');
const { recordAuditLog } = require('./auditLog.service');

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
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

function resolvePaymentStatus(grandTotal, paidAmount) {
  if (paidAmount <= 0) return 'unpaid';
  if (paidAmount >= grandTotal) return 'paid';
  return 'partial';
}

async function prepareSalesItems(tenantId, items, status, session = null) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(400, 'Sale must include at least one item.');
  }

  let subtotal = 0;
  let totalTax = 0;
  const preparedItems = [];
  const seenImeiIds = new Set();
  const productById = new Map();
  const requestedQtyByProduct = new Map();

  for (const rawItem of items) {
    const prodKey = String(rawItem.productId);
    let product = productById.get(prodKey);
    if (!product) {
      product = await findTenantRecord(Product, rawItem.productId, tenantId, {
        label: 'Product',
        session
      });
      productById.set(prodKey, product);
    }

    const quantity = Number(rawItem.quantity);
    const totalRequested = (requestedQtyByProduct.get(prodKey) || 0) + quantity;
    requestedQtyByProduct.set(prodKey, totalRequested);
    if (status === 'completed' && product.currentStock < totalRequested) {
      throw new ApiError(
        400,
        `Insufficient stock for "${product.name}". Available: ${product.currentStock}, requested: ${totalRequested}.`
      );
    }

    const imeiDocs = [];
    if (product.trackImei && status === 'completed') {
      const imeiIds = Array.isArray(rawItem.imeiIds) ? rawItem.imeiIds : [];
      if (imeiIds.length !== quantity) {
        throw new ApiError(
          400,
          `IMEI-tracked product "${product.name}" requires exactly ${quantity} IMEI IDs.`
        );
      }

      for (const imeiId of imeiIds) {
        const idStr = String(imeiId);
        if (seenImeiIds.has(idStr)) {
          throw new ApiError(400, 'Duplicate IMEI ID provided in the same sale.');
        }
        seenImeiIds.add(idStr);

        const { imei, purchaseItem } = await resolveImeiInTenant(tenantId, imeiId, session);
        if (String(purchaseItem.productId) !== String(product._id)) {
          throw new ApiError(400, `IMEI ${imei.imeiNumber} does not belong to product "${product.name}".`);
        }
        if (imei.status !== 'in_stock') {
          throw new ApiError(409, `IMEI ${imei.imeiNumber} is "${imei.status}" and unavailable for sale.`);
        }

        imeiDocs.push(imei);
      }
    }

    const gstRate = rawItem.gstRate !== undefined ? rawItem.gstRate : product.gstRate;
    const calc = computeLineAmounts({ ...rawItem, gstRate });
    subtotal += calc.taxableAmount;
    totalTax += calc.taxAmount;

    preparedItems.push({ product, calc, imeiDocs });
  }

  return {
    preparedItems,
    subtotal: Number(subtotal.toFixed(2)),
    totalTax: Number(totalTax.toFixed(2))
  };
}

async function persistSalesItems({ tenantId, userId, sale, preparedItems, status, session }) {
  const createdItems = [];

  for (const entry of preparedItems) {
    const [salesItem] = await SalesItem.create(
      [
        {
          salesId: sale._id,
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

    const linkedImeis = [];
    if (status === 'completed') {
      const nextStock = entry.product.currentStock - entry.calc.quantity;
      entry.product.currentStock = nextStock;
      await entry.product.save({ session });

      if (entry.imeiDocs.length > 0) {
        let runningBalance = nextStock + entry.imeiDocs.length;
        for (const imeiDoc of entry.imeiDocs) {
          imeiDoc.status = 'sold';
          await imeiDoc.save({ session });

          const [link] = await SalesItemIMEI.create(
            [{ salesItemId: salesItem._id, imeiId: imeiDoc._id }],
            { session }
          );
          linkedImeis.push(link);

          runningBalance -= 1;
          await recordStockMovement({
            tenantId,
            productId: entry.product._id,
            imeiId: imeiDoc._id,
            userId,
            referenceType: 'Sales',
            referenceId: sale._id,
            movementType: 'sale_out',
            quantityIn: 0,
            quantityOut: 1,
            balanceAfter: runningBalance,
            movementDate: sale.invoiceDate,
            session
          });
        }
      } else {
        await recordStockMovement({
          tenantId,
          productId: entry.product._id,
          imeiId: null,
          userId,
          referenceType: 'Sales',
          referenceId: sale._id,
          movementType: 'sale_out',
          quantityIn: 0,
          quantityOut: entry.calc.quantity,
          balanceAfter: nextStock,
          movementDate: sale.invoiceDate,
          session
        });
      }
    }

    createdItems.push({
      ...salesItem.toObject(),
      imeis: linkedImeis
    });
  }

  return createdItems;
}

async function computeSalesMetaMaps(tenantId, saleIds) {
  if (!saleIds.length) {
    return { returnedBySaleId: new Map(), modeBySaleId: new Map(), refundedBySaleId: new Map() };
  }

  const [salesReturns, allocations] = await Promise.all([
    SalesReturn.find({
      tenantId,
      salesId: { $in: saleIds },
      status: { $ne: 'cancelled' }
    }).lean(),
    PaymentAllocation.find({
      invoiceType: 'Sales',
      invoiceId: { $in: saleIds }
    })
      .populate('paymentId', 'paymentMode status')
      .sort({ createdAt: -1 })
      .lean()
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

  const refundAllocations = salesReturnIds.length > 0
    ? await PaymentAllocation.find({
        invoiceType: 'SalesReturn',
        invoiceId: { $in: salesReturnIds }
      }).lean()
    : [];

  const refundedBySaleId = new Map();
  for (const alloc of refundAllocations) {
    const saleKey = returnToSaleId.get(String(alloc.invoiceId));
    if (saleKey) {
      refundedBySaleId.set(saleKey, round2((refundedBySaleId.get(saleKey) || 0) + alloc.allocatedAmount));
    }
  }

  const modeBySaleId = new Map();
  for (const alloc of allocations) {
    const key = String(alloc.invoiceId);
    if (!modeBySaleId.has(key) && alloc.paymentId?.status === 'completed') {
      modeBySaleId.set(key, alloc.paymentId.paymentMode);
    }
  }

  return { returnedBySaleId, modeBySaleId, refundedBySaleId };
}

function attachSaleSummary(sale, returnedAmount, paymentMode, refundedAmount = 0) {
  const isInactive = ['cancelled', 'draft'].includes(sale.status);
  const netDue = Math.max(0, round2((sale.grandTotal || 0) - returnedAmount));
  const grossPaidAmount = round2(Number(sale.paidAmount) || 0);
  const netPaidAmount = Math.max(0, round2(grossPaidAmount - refundedAmount));
  const netBalanceAmount = isInactive
    ? 0
    : Math.max(0, round2(netDue - netPaidAmount));
  const refundableAmount = isInactive
    ? 0
    : Math.max(0, round2(grossPaidAmount - netDue - refundedAmount));

  let payLabel = 'Unpaid';
  if (sale.status === 'draft') payLabel = 'Draft';
  else if (sale.status === 'cancelled') payLabel = 'Cancelled';
  else if (sale.status === 'returned' || (netDue === 0 && returnedAmount > 0)) payLabel = 'Returned';
  else if (netBalanceAmount <= 0) payLabel = 'Paid';
  else if (netPaidAmount > 0) payLabel = 'Partial';

  return {
    ...sale,
    customerName: sale.customerId?.name || 'Walk-in Customer',
    customerPhone: sale.customerId?.phone || '',
    customerState: sale.customerId?.state || '',
    customerGstin: sale.customerId?.gstin || '',
    paidAmount: netPaidAmount,
    grossPaidAmount,
    returnedAmount: round2(returnedAmount),
    refundedAmount: round2(refundedAmount),
    refundableAmount,
    netBalanceAmount,
    payLabel,
    paymentMode: paymentMode || null
  };
}

async function createSale(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const customer = await findTenantRecord(Customer, data.customerId, tenantId, {
      label: 'Customer',
      session
    });

    const status = data.status || 'completed';
    if (status === 'returned' || status === 'partially_returned') {
      throw new ApiError(400, 'New sale cannot be created in a returned status.');
    }

    const { preparedItems, subtotal, totalTax } = await prepareSalesItems(tenantId, data.items, status, session);
    const headerDiscount = Number(data.discount || 0);
    const grandTotal = Math.max(0, Number((subtotal + totalTax - headerDiscount).toFixed(2)));
    const paidAmount = status === 'draft' ? 0 : Math.min(grandTotal, Math.max(0, Number(data.paidAmount || 0)));
    const balanceAmount = status === 'draft' ? grandTotal : Number((grandTotal - paidAmount).toFixed(2));
    const paymentStatus = resolvePaymentStatus(grandTotal, paidAmount);

    const [sale] = await Sales.create(
      [
        {
          tenantId,
          customerId: customer._id,
          userId,
          invoiceNumber: data.invoiceNumber,
          invoiceDate: data.invoiceDate || new Date(),
          subtotal,
          discount: headerDiscount,
          taxAmount: totalTax,
          grandTotal,
          paidAmount,
          balanceAmount,
          paymentStatus,
          status
        }
      ],
      { session }
    );

    const createdItems = await persistSalesItems({
      tenantId,
      userId,
      sale,
      preparedItems,
      status,
      session
    });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'sales',
      description: `Created sale invoice ${sale.invoiceNumber} (Total: ${sale.grandTotal}, Status: ${sale.status})`,
      session
    });

    return {
      ...sale.toObject(),
      items: createdItems
    };
  });
}

async function updateSale(tenantId, userId, salesId, data) {
  return runInTransaction(async (session) => {
    const sale = await findTenantRecord(Sales, salesId, tenantId, {
      label: 'Sales',
      session
    });

    if (sale.status !== 'draft') {
      throw new ApiError(400, 'Only draft invoices can be edited.');
    }

    const nextStatus = data.status || sale.status;
    if (!['draft', 'completed'].includes(nextStatus)) {
      throw new ApiError(400, 'Draft sale status can only be set to draft or completed.');
    }

    if (data.customerId) {
      await findTenantRecord(Customer, data.customerId, tenantId, { label: 'Customer', session });
      sale.customerId = data.customerId;
    }
    if (data.invoiceNumber !== undefined) sale.invoiceNumber = data.invoiceNumber;
    if (data.invoiceDate !== undefined) sale.invoiceDate = data.invoiceDate;

    let rawItems = data.items;
    if (!Array.isArray(rawItems)) {
      const existingItems = await SalesItem.find({ salesId: sale._id }).session(session || null).lean();
      rawItems = existingItems.map((it) => ({
        productId: it.productId,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discount: it.discount,
        gstRate: it.gstRate,
        imeiIds: (data.imeiIdsByProduct && data.imeiIdsByProduct[String(it.productId)]) || []
      }));
    }

    const { preparedItems, subtotal, totalTax } = await prepareSalesItems(tenantId, rawItems, nextStatus, session);
    const headerDiscount = data.discount !== undefined ? Number(data.discount) : sale.discount;
    const grandTotal = Math.max(0, Number((subtotal + totalTax - headerDiscount).toFixed(2)));
    const paidAmount = nextStatus === 'draft'
      ? 0
      : Math.min(grandTotal, Math.max(0, Number(data.paidAmount ?? sale.paidAmount ?? 0)));
    const balanceAmount = nextStatus === 'draft' ? grandTotal : Number((grandTotal - paidAmount).toFixed(2));

    sale.subtotal = subtotal;
    sale.discount = headerDiscount;
    sale.taxAmount = totalTax;
    sale.grandTotal = grandTotal;
    sale.paidAmount = paidAmount;
    sale.balanceAmount = balanceAmount;
    sale.paymentStatus = resolvePaymentStatus(grandTotal, paidAmount);
    sale.status = nextStatus;
    await sale.save({ session });

    await SalesItem.deleteMany({ salesId: sale._id }).session(session || null);
    const createdItems = await persistSalesItems({
      tenantId,
      userId,
      sale,
      preparedItems,
      status: nextStatus,
      session
    });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'UPDATE',
      module: 'sales',
      description: `Updated sale invoice ${sale.invoiceNumber} (Status: ${sale.status})`,
      session
    });

    return {
      ...sale.toObject(),
      items: createdItems
    };
  });
}

async function cancelSale(tenantId, userId, salesId) {
  return runInTransaction(async (session) => {
    const sale = await findTenantRecord(Sales, salesId, tenantId, {
      label: 'Sales',
      session
    });

    if (sale.status === 'cancelled') {
      throw new ApiError(400, 'Invoice is already cancelled.');
    }

    if (['partially_returned', 'returned'].includes(sale.status)) {
      throw new ApiError(409, 'Cannot cancel an invoice that already has sales returns.');
    }

    const [returnCount, allocationCount] = await Promise.all([
      SalesReturn.countDocuments({
        tenantId,
        salesId: sale._id,
        status: { $ne: 'cancelled' }
      }).session(session || null),
      PaymentAllocation.countDocuments({
        invoiceType: 'Sales',
        invoiceId: sale._id
      }).session(session || null)
    ]);

    if (returnCount > 0 || allocationCount > 0) {
      throw new ApiError(409, 'Cannot cancel an invoice with existing returns or allocated payments.');
    }

    if (sale.status === 'completed') {
      const items = await SalesItem.find({ salesId: sale._id }).session(session || null);
      for (const item of items) {
        const product = await findTenantRecord(Product, item.productId, tenantId, {
          label: 'Product',
          session
        });

        const links = await SalesItemIMEI.find({ salesItemId: item._id }).session(session || null);
        const imeiDocs = [];
        for (const link of links) {
          const { imei } = await resolveImeiInTenant(tenantId, link.imeiId, session);
          if (imei.status !== 'sold') {
            throw new ApiError(
              409,
              `Cannot cancel invoice because IMEI ${imei.imeiNumber} is currently "${imei.status}".`
            );
          }
          const openServiceJobs = await ServiceJob.countDocuments({
            tenantId,
            imeiId: imei._id,
            status: { $nin: ['delivered', 'cancelled'] }
          }).session(session || null);
          if (openServiceJobs > 0) {
            throw new ApiError(
              409,
              `Cannot cancel invoice because IMEI ${imei.imeiNumber} has an open service job.`
            );
          }
          imeiDocs.push(imei);
        }

        const nextStock = product.currentStock + item.quantity;
        product.currentStock = nextStock;
        await product.save({ session });

        if (imeiDocs.length > 0) {
          let runningBalance = nextStock - imeiDocs.length;
          for (const imeiDoc of imeiDocs) {
            imeiDoc.status = 'in_stock';
            await imeiDoc.save({ session });

            runningBalance += 1;
            await recordStockMovement({
              tenantId,
              productId: product._id,
              imeiId: imeiDoc._id,
              userId,
              referenceType: 'Sales',
              referenceId: sale._id,
              movementType: 'sales_return_in',
              quantityIn: 1,
              quantityOut: 0,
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
            referenceType: 'Sales',
            referenceId: sale._id,
            movementType: 'sales_return_in',
            quantityIn: item.quantity,
            quantityOut: 0,
            balanceAfter: nextStock,
            movementDate: new Date(),
            session
          });
        }
      }
    }

    sale.status = 'cancelled';
    sale.paidAmount = 0;
    sale.balanceAmount = 0;
    sale.paymentStatus = 'unpaid';
    await sale.save({ session });

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CANCEL',
      module: 'sales',
      description: `Cancelled sale invoice ${sale.invoiceNumber}`,
      session
    });

    return sale.toObject();
  });
}

async function listSales(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-invoiceDate' });
  const filter = { tenantId };
  if (query.customerId) filter.customerId = query.customerId;
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;

  const [items, total] = await Promise.all([
    Sales.find(filter)
      .populate('customerId', 'name phone email gstin state address customerType')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Sales.countDocuments(filter)
  ]);

  const { returnedBySaleId, modeBySaleId, refundedBySaleId } = await computeSalesMetaMaps(
    tenantId,
    items.map((s) => s._id)
  );

  const enrichedItems = items.map((s) =>
    attachSaleSummary(
      s,
      returnedBySaleId.get(String(s._id)) || 0,
      modeBySaleId.get(String(s._id)),
      refundedBySaleId.get(String(s._id)) || 0
    )
  );

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getSaleById(tenantId, salesId) {
  const sale = await findTenantRecord(Sales, salesId, tenantId, { label: 'Sales' });
  await sale.populate([
    { path: 'customerId', select: 'name phone email gstin state address customerType' },
    { path: 'userId', select: 'email' }
  ]);

  const items = await SalesItem.find({ salesId: sale._id })
    .populate('productId', 'name sku variant hsn trackImei')
    .lean();

  const itemIds = items.map((i) => i._id);
  const [imeiLinks, priorReturnIds, metaMaps] = await Promise.all([
    SalesItemIMEI.find({ salesItemId: { $in: itemIds } })
      .populate('imeiId', 'imeiNumber serialNumber status')
      .lean(),
    SalesReturn.find({
      tenantId,
      salesId: sale._id,
      status: { $ne: 'cancelled' }
    }).distinct('_id'),
    computeSalesMetaMaps(tenantId, [sale._id])
  ]);

  const priorReturnItems = priorReturnIds.length > 0
    ? await SalesReturnItem.find({ salesReturnId: { $in: priorReturnIds } }).lean()
    : [];

  const returnedQtyByItemId = new Map();
  for (const rItem of priorReturnItems) {
    const key = String(rItem.salesItemId);
    returnedQtyByItemId.set(key, (returnedQtyByItemId.get(key) || 0) + rItem.quantity);
  }

  const imeisByItem = new Map();
  for (const link of imeiLinks) {
    const key = String(link.salesItemId);
    if (!imeisByItem.has(key)) imeisByItem.set(key, []);
    imeisByItem.get(key).push(link.imeiId);
  }

  const saleObj = sale.toObject();
  const enrichedSummary = attachSaleSummary(
    saleObj,
    metaMaps.returnedBySaleId.get(String(sale._id)) || 0,
    metaMaps.modeBySaleId.get(String(sale._id)),
    metaMaps.refundedBySaleId.get(String(sale._id)) || 0
  );

  return {
    ...enrichedSummary,
    items: items.map((item) => {
      const returnedQuantity = returnedQtyByItemId.get(String(item._id)) || 0;
      return {
        ...item,
        returnedQuantity,
        remainingQuantity: Math.max(0, item.quantity - returnedQuantity),
        imeis: imeisByItem.get(String(item._id)) || []
      };
    })
  };
}

module.exports = {
  createSale,
  updateSale,
  cancelSale,
  listSales,
  getSaleById,
  resolvePaymentStatus
};
