const Sales = require('../models/sales.model');
const SalesItem = require('../models/salesItem.model');
const SalesItemIMEI = require('../models/salesItemIMEI.model');
const Customer = require('../models/customer.model');
const Product = require('../models/product.model');
const { runInTransaction } = require('../config/database.config');
const { ApiError } = require('../utils/apiResponse.util');
const { findTenantRecord } = require('../utils/referenceValidator.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { resolveImeiInTenant } = require('./imei.service');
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

function resolvePaymentStatus(grandTotal, paidAmount) {
  if (paidAmount <= 0) return 'unpaid';
  if (paidAmount >= grandTotal) return 'paid';
  return 'partial';
}

async function createSale(tenantId, userId, data) {
  return runInTransaction(async (session) => {
    const customer = await findTenantRecord(Customer, data.customerId, tenantId, {
      label: 'Customer',
      session
    });

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new ApiError(400, 'Sale must include at least one item.');
    }

    const status = data.status || 'completed';
    if (status === 'returned' || status === 'partially_returned') {
      throw new ApiError(400, 'New sale cannot be created in a returned status.');
    }

    let subtotal = 0;
    let totalTax = 0;
    const preparedItems = [];
    const seenImeiIds = new Set();

    for (const rawItem of data.items) {
      const product = await findTenantRecord(Product, rawItem.productId, tenantId, {
        label: 'Product',
        session
      });

      const quantity = Number(rawItem.quantity);
      if (status === 'completed' && product.currentStock < quantity) {
        throw new ApiError(
          400,
          `Insufficient stock for "${product.name}". Available: ${product.currentStock}, requested: ${quantity}.`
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

    const headerDiscount = Number(data.discount || 0);
    subtotal = Number(subtotal.toFixed(2));
    totalTax = Number(totalTax.toFixed(2));
    const grandTotal = Math.max(0, Number((subtotal + totalTax - headerDiscount).toFixed(2)));
    const paidAmount = Math.min(grandTotal, Math.max(0, Number(data.paidAmount || 0)));
    const balanceAmount = Number((grandTotal - paidAmount).toFixed(2));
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

    await recordAuditLog({
      tenantId,
      userId,
      action: 'CREATE',
      module: 'sales',
      description: `Created sale invoice ${sale.invoiceNumber} (Total: ${sale.grandTotal})`,
      session
    });

    return {
      ...sale.toObject(),
      items: createdItems
    };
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
      .populate('customerId', 'name phone customerType')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Sales.countDocuments(filter)
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
}

async function getSaleById(tenantId, salesId) {
  const sale = await findTenantRecord(Sales, salesId, tenantId, { label: 'Sales' });
  await sale.populate([
    { path: 'customerId', select: 'name phone email gstin' },
    { path: 'userId', select: 'email' }
  ]);

  const items = await SalesItem.find({ salesId: sale._id })
    .populate('productId', 'name sku variant trackImei')
    .lean();

  const itemIds = items.map((i) => i._id);
  const imeiLinks = await SalesItemIMEI.find({ salesItemId: { $in: itemIds } })
    .populate('imeiId', 'imeiNumber serialNumber status')
    .lean();

  const imeisByItem = new Map();
  for (const link of imeiLinks) {
    const key = String(link.salesItemId);
    if (!imeisByItem.has(key)) imeisByItem.set(key, []);
    imeisByItem.get(key).push(link.imeiId);
  }

  return {
    ...sale.toObject(),
    items: items.map((item) => ({
      ...item,
      imeis: imeisByItem.get(String(item._id)) || []
    }))
  };
}

module.exports = {
  createSale,
  listSales,
  getSaleById,
  resolvePaymentStatus
};
