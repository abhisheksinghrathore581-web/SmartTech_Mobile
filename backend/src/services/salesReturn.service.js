const Sales = require('../models/sales.model');
const SalesItem = require('../models/salesItem.model');
const SalesItemIMEI = require('../models/salesItemIMEI.model');
const SalesReturn = require('../models/salesReturn.model');
const SalesReturnItem = require('../models/salesReturnItem.model');
const Payment = require('../models/payment.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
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

async function generateUniqueRefundPaymentNumber(tenantId, baseCandidate, session = null) {
  const cleanBase = String(baseCandidate || '').trim().toUpperCase();
  if (cleanBase && !(await Payment.exists({ tenantId, paymentNumber: cleanBase }).session(session || null))) {
    return cleanBase;
  }
  const prefix = cleanBase || `CREF-${Date.now().toString().slice(-6)}`;
  if (!(await Payment.exists({ tenantId, paymentNumber: prefix }).session(session || null))) {
    return prefix;
  }
  let idx = 2;
  while (idx < 1000) {
    const candidate = `${prefix}-${idx}`;
    if (!(await Payment.exists({ tenantId, paymentNumber: candidate }).session(session || null))) {
      return candidate;
    }
    idx += 1;
  }
  return `CREF-${Date.now().toString(36).toUpperCase()}`;
}

async function computeSalesReturnFinancialMaps(tenantId, salesIds) {
  if (!salesIds.length) {
    return {
      returnedBySaleId: new Map(),
      refundedBySaleId: new Map(),
      refundedByReturnId: new Map()
    };
  }

  const priorReturns = await SalesReturn.find({
    tenantId,
    salesId: { $in: salesIds },
    status: { $ne: 'cancelled' }
  }).lean();

  const returnedBySaleId = new Map();
  const returnToSaleId = new Map();
  const returnIds = [];
  for (const sr of priorReturns) {
    const saleKey = String(sr.salesId);
    const srKey = String(sr._id);
    returnedBySaleId.set(saleKey, round2((returnedBySaleId.get(saleKey) || 0) + (Number(sr.grandTotal) || 0)));
    returnToSaleId.set(srKey, saleKey);
    returnIds.push(sr._id);
  }

  const refundAllocs = returnIds.length > 0
    ? await PaymentAllocation.find({
        invoiceType: 'SalesReturn',
        invoiceId: { $in: returnIds }
      }).lean()
    : [];

  const refundedByReturnId = new Map();
  const refundedBySaleId = new Map();
  for (const alloc of refundAllocs) {
    const srKey = String(alloc.invoiceId);
    refundedByReturnId.set(srKey, round2((refundedByReturnId.get(srKey) || 0) + alloc.allocatedAmount));
    const saleKey = returnToSaleId.get(srKey);
    if (saleKey) {
      refundedBySaleId.set(saleKey, round2((refundedBySaleId.get(saleKey) || 0) + alloc.allocatedAmount));
    }
  }

  return { returnedBySaleId, refundedBySaleId, refundedByReturnId };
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

async function createSalesReturn(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const sale = await findTenantRecord(Sales, data.salesId, tenantId, {
      label: 'Sales',
      session
    });

    if (!['completed', 'partially_returned'].includes(sale.status)) {
      throw new ApiError(400, `Cannot return a sale with status "${sale.status}".`);
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new ApiError(400, 'Sales return must include at least one item.');
    }

    const originalItems = await SalesItem.find({ salesId: sale._id }).session(session || null);
    const originalItemMap = new Map(originalItems.map((item) => [String(item._id), item]));

    const priorReturns = await SalesReturn.find({
      tenantId,
      salesId: sale._id,
      status: { $ne: 'cancelled' }
    })
      .session(session || null)
      .lean();
    const priorReturnIds = priorReturns.map((r) => r._id);
    const priorReturnedTotal = round2(priorReturns.reduce((sum, r) => sum + (Number(r.grandTotal) || 0), 0));

    const priorReturnItems = priorReturnIds.length > 0
      ? await SalesReturnItem.find({ salesReturnId: { $in: priorReturnIds } }).session(session || null)
      : [];

    const returnedQtyByItemId = new Map();
    for (const rItem of priorReturnItems) {
      const key = String(rItem.salesItemId);
      returnedQtyByItemId.set(key, (returnedQtyByItemId.get(key) || 0) + rItem.quantity);
    }

    let subtotal = 0;
    let totalTax = 0;
    const preparedReturnItems = [];

    for (const reqItem of data.items) {
      const salesItem = originalItemMap.get(String(reqItem.salesItemId));
      if (!salesItem) {
        throw new ApiError(400, `SalesItem ${reqItem.salesItemId} does not belong to this sale.`);
      }

      const prevReturned = returnedQtyByItemId.get(String(salesItem._id)) || 0;
      const returnQty = Number(reqItem.quantity);
      const remainingQty = salesItem.quantity - prevReturned;

      if (returnQty > remainingQty) {
        throw new ApiError(
          400,
          `Return quantity (${returnQty}) exceeds remaining returnable quantity (${remainingQty}) for SalesItem ${salesItem._id}.`
        );
      }
      returnedQtyByItemId.set(String(salesItem._id), prevReturned + returnQty);

      const product = await findTenantRecord(Product, salesItem.productId, tenantId, {
        label: 'Product',
        session
      });

      const imeiDocs = [];
      if (product.trackImei) {
        const imeiIds = Array.isArray(reqItem.imeiIds) ? reqItem.imeiIds : [];
        if (imeiIds.length !== returnQty) {
          throw new ApiError(
            400,
            `IMEI-tracked product "${product.name}" requires ${returnQty} IMEI IDs for sales return.`
          );
        }

        const soldLinks = await SalesItemIMEI.find({ salesItemId: salesItem._id })
          .select('imeiId')
          .session(session || null)
          .lean();
        const soldImeiSet = new Set(soldLinks.map((l) => String(l.imeiId)));

        for (const imeiId of imeiIds) {
          if (!soldImeiSet.has(String(imeiId))) {
            throw new ApiError(400, `IMEI ${imeiId} was not sold in SalesItem ${salesItem._id}.`);
          }
          const { imei } = await resolveImeiInTenant(tenantId, imeiId, session);
          if (imei.status !== 'sold') {
            throw new ApiError(400, `IMEI ${imei.imeiNumber} is currently "${imei.status}" and cannot be returned.`);
          }
          imeiDocs.push(imei);
        }
      }

      const unitPrice = reqItem.unitPrice !== undefined ? Number(reqItem.unitPrice) : salesItem.unitPrice;
      const discount = reqItem.discount !== undefined ? Number(reqItem.discount) : 0;
      const gstRate = reqItem.gstRate !== undefined ? Number(reqItem.gstRate) : salesItem.gstRate;

      const calc = computeLineAmounts({ quantity: returnQty, unitPrice, discount, gstRate });
      subtotal += calc.taxableAmount;
      totalTax += calc.taxAmount;

      preparedReturnItems.push({ salesItem, product, calc, imeiDocs });
    }

    subtotal = Number(subtotal.toFixed(2));
    totalTax = Number(totalTax.toFixed(2));
    const grandTotal = Number((subtotal + totalTax).toFixed(2));
    const status = data.status || 'completed';
    const requestedRefund = round2(Number(data.refundAmount) || 0);

    if (requestedRefund > 0 && status !== 'completed') {
      throw new ApiError(400, 'Immediate customer refund requires the credit note status to be completed.');
    }

    const priorRefundAllocs = priorReturnIds.length > 0
      ? await PaymentAllocation.find({
          invoiceType: 'SalesReturn',
          invoiceId: { $in: priorReturnIds }
        })
          .session(session || null)
          .lean()
      : [];
    const priorRefundedTotal = round2(
      priorRefundAllocs.reduce((sum, a) => sum + (Number(a.allocatedAmount) || 0), 0)
    );
    const totalReturnedAfter = round2(priorReturnedTotal + grandTotal);
    const saleNetDueAfter = Math.max(0, round2((sale.grandTotal || 0) - totalReturnedAfter));
    const saleOverpaidRemaining = Math.max(
      0,
      round2((Number(sale.paidAmount) || 0) - saleNetDueAfter - priorRefundedTotal)
    );
    const maxRefundableForThisReturn = Math.min(grandTotal, saleOverpaidRemaining);

    if (requestedRefund > maxRefundableForThisReturn) {
      throw new ApiError(
        400,
        `Refund amount (${requestedRefund}) exceeds maximum refundable balance (${maxRefundableForThisReturn}) for this return.`
      );
    }

    const [salesReturn] = await SalesReturn.create(
      [
        {
          tenantId,
          salesId: sale._id,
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
      const [retItem] = await SalesReturnItem.create(
        [
          {
            salesReturnId: salesReturn._id,
            salesItemId: entry.salesItem._id,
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
        const nextStock = entry.product.currentStock + entry.calc.quantity;
        entry.product.currentStock = nextStock;
        await entry.product.save({ session });

        if (entry.imeiDocs.length > 0) {
          let runningBalance = nextStock - entry.imeiDocs.length;
          for (const imeiDoc of entry.imeiDocs) {
            imeiDoc.status = 'in_stock';
            await imeiDoc.save({ session });

            runningBalance += 1;
            await recordStockMovement({
              tenantId,
              productId: entry.product._id,
              imeiId: imeiDoc._id,
              userId,
              referenceType: 'SalesReturn',
              referenceId: salesReturn._id,
              movementType: 'sales_return_in',
              quantityIn: 1,
              quantityOut: 0,
              balanceAfter: runningBalance,
              movementDate: salesReturn.returnDate,
              session
            });
          }
        } else {
          await recordStockMovement({
            tenantId,
            productId: entry.product._id,
            imeiId: null,
            userId,
            referenceType: 'SalesReturn',
            referenceId: salesReturn._id,
            movementType: 'sales_return_in',
            quantityIn: entry.calc.quantity,
            quantityOut: 0,
            balanceAfter: nextStock,
            movementDate: salesReturn.returnDate,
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
      sale.status = allFullyReturned ? 'returned' : 'partially_returned';
      await sale.save({ session });
    }

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'sales_return',
      description: `Created sales return ${salesReturn.returnNumber} for invoice ${sale.invoiceNumber}`,
      session
    });

    let refundPayment = null;
    if (requestedRefund > 0 && status === 'completed') {
      const paymentNumber = await generateUniqueRefundPaymentNumber(
        tenantId,
        data.refundPaymentNumber || `CREF-${String(salesReturn.returnNumber).replace(/[^A-Z0-9-]/gi, '')}`,
        session
      );
      const paymentMode = data.refundPaymentMode || 'upi';
      const [createdRefund] = await Payment.create(
        [
          {
            tenantId,
            userId,
            paymentType: 'payment',
            partyType: 'Customer',
            partyId: sale.customerId,
            paymentNumber,
            paymentDate: salesReturn.returnDate || new Date(),
            amount: requestedRefund,
            paymentMode,
            reference: data.refundReference || salesReturn.returnNumber,
            notes: data.refundNotes || `Customer refund against Credit Note ${salesReturn.returnNumber}`,
            status: 'completed'
          }
        ],
        { session }
      );

      await PaymentAllocation.create(
        [
          {
            paymentId: createdRefund._id,
            invoiceType: 'SalesReturn',
            invoiceId: salesReturn._id,
            allocatedAmount: requestedRefund,
            allocatedDate: salesReturn.returnDate || new Date()
          }
        ],
        { session }
      );

      await recordAuditLog({
        tenantId,
        userId,
        action: 'CREATE',
        module: 'payment',
        description: `Issued customer refund ${paymentNumber} (${requestedRefund}) for ${salesReturn.returnNumber}`,
        session
      });

      refundPayment = createdRefund.toObject();
    }

    const refundableAmount = status === 'completed'
      ? round2(Math.max(0, maxRefundableForThisReturn - requestedRefund))
      : 0;

    return {
      ...salesReturn.toObject(),
      items: createdItems,
      refundPayment,
      refundedAmount: requestedRefund,
      refundableAmount
    };
  });
}

async function listSalesReturns(tenantId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultSort: '-returnDate' });
  const filter = { tenantId };
  if (query.salesId) filter.salesId = query.salesId;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    SalesReturn.find(filter)
      .populate({
        path: 'salesId',
        select: 'invoiceNumber customerId grandTotal paidAmount status',
        populate: { path: 'customerId', select: 'name state' }
      })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    SalesReturn.countDocuments(filter)
  ]);

  const saleIds = Array.from(
    new Set(items.map((r) => String(r.salesId?._id || r.salesId || '')).filter(Boolean))
  );
  const { returnedBySaleId, refundedBySaleId, refundedByReturnId } =
    await computeSalesReturnFinancialMaps(tenantId, saleIds);

  const enrichedItems = items.map((ret) => {
    const saleKey = String(ret.salesId?._id || ret.salesId || '');
    const srKey = String(ret._id);
    const saleGrandTotal = Number(ret.salesId?.grandTotal || 0);
    const saleReturned = returnedBySaleId.get(saleKey) || 0;
    const salePaid = Number(ret.salesId?.paidAmount || 0);
    const saleRefunded = refundedBySaleId.get(saleKey) || 0;
    const saleNetDue = Math.max(0, round2(saleGrandTotal - saleReturned));
    const saleOverpaidRemaining = Math.max(0, round2(salePaid - saleNetDue - saleRefunded));
    const refundedAmount = refundedByReturnId.get(srKey) || 0;
    const unrefundedReturn = Math.max(0, round2(Number(ret.grandTotal || 0) - refundedAmount));
    const refundableAmount = ret.status === 'cancelled' ? 0 : round2(Math.min(unrefundedReturn, saleOverpaidRemaining));

    return {
      ...ret,
      invoiceNumber: ret.salesId?.invoiceNumber || '',
      customerId: ret.salesId?.customerId?._id ? String(ret.salesId.customerId._id) : '',
      customerName: ret.salesId?.customerId?.name || '',
      customerState: ret.salesId?.customerId?.state || '',
      refundedAmount: round2(refundedAmount),
      refundableAmount
    };
  });

  return { items: enrichedItems, meta: buildPaginationMeta(total, page, limit) };
}

async function getSalesReturnById(tenantId, returnId) {
  const doc = await findTenantRecord(SalesReturn, returnId, tenantId, { label: 'SalesReturn' });
  await doc.populate({
    path: 'salesId',
    select: 'invoiceNumber customerId grandTotal paidAmount status',
    populate: { path: 'customerId', select: 'name state' }
  });
  const items = await SalesReturnItem.find({ salesReturnId: doc._id })
    .populate({
      path: 'salesItemId',
      populate: { path: 'productId', select: 'name sku variant' }
    })
    .lean();

  const saleKey = String(doc.salesId?._id || doc.salesId || '');
  const { returnedBySaleId, refundedBySaleId, refundedByReturnId } =
    await computeSalesReturnFinancialMaps(tenantId, saleKey ? [doc.salesId._id] : []);
  const saleNetDue = Math.max(0, round2(Number(doc.salesId?.grandTotal || 0) - (returnedBySaleId.get(saleKey) || 0)));
  const saleOverpaidRemaining = Math.max(
    0,
    round2((Number(doc.salesId?.paidAmount || 0)) - saleNetDue - (refundedBySaleId.get(saleKey) || 0))
  );
  const refundedAmount = refundedByReturnId.get(String(doc._id)) || 0;
  const refundableAmount =
    doc.status === 'cancelled'
      ? 0
      : round2(Math.min(Math.max(0, round2(Number(doc.grandTotal || 0) - refundedAmount)), saleOverpaidRemaining));

  return {
    ...doc.toObject(),
    invoiceNumber: doc.salesId?.invoiceNumber || '',
    customerId: doc.salesId?.customerId?._id ? String(doc.salesId.customerId._id) : '',
    customerName: doc.salesId?.customerId?.name || '',
    refundedAmount: round2(refundedAmount),
    refundableAmount,
    items
  };
}

module.exports = {
  createSalesReturn,
  listSalesReturns,
  getSalesReturnById
};
