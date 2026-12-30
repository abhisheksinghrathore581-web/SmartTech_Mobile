const Tenant = require('../models/tenant.model');
const TenantSetting = require('../models/tenantSetting.model');
const Sales = require('../models/sales.model');
const SalesItem = require('../models/salesItem.model');
const SalesReturn = require('../models/salesReturn.model');
const SalesReturnItem = require('../models/salesReturnItem.model');
const Purchase = require('../models/purchase.model');
const PurchaseItem = require('../models/purchaseItem.model');
const PurchaseReturn = require('../models/purchaseReturn.model');
const Product = require('../models/product.model');
const Category = require('../models/category.model');
const IMEI = require('../models/imei.model');
const Customer = require('../models/customer.model');
const Supplier = require('../models/supplier.model');
const Payment = require('../models/payment.model');
const PaymentAllocation = require('../models/paymentAllocation.model');
const Expense = require('../models/expense.model');
const ServiceJob = require('../models/serviceJob.model');
const { ApiError } = require('../utils/apiResponse.util');

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

const PAYMENT_MODE_LABELS = {
  cash: 'Cash',
  card: 'Card',
  upi: 'UPI',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  other: 'Other'
};

const PAYMENT_STATUS_LABELS = {
  paid: 'Paid',
  partial: 'Partial',
  unpaid: 'Unpaid'
};

/**
 * Aggregate live ERP dashboard KPIs, trends, recent invoices, low stock alerts,
 * and open service jobs for the authenticated tenant from MongoDB.
 */
async function getDashboardSummary(tenantId) {
  const [tenant, settings] = await Promise.all([
    Tenant.findById(tenantId).lean(),
    TenantSetting.findOne({ tenantId }).lean()
  ]);

  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const [
    sales,
    salesReturns,
    purchases,
    purchaseReturns,
    products,
    categories,
    customers,
    suppliers,
    payments,
    expenses,
    serviceJobs
  ] = await Promise.all([
    Sales.find({ tenantId }).populate('customerId', 'name').sort({ invoiceDate: -1, createdAt: -1 }).lean(),
    SalesReturn.find({ tenantId, status: { $ne: 'cancelled' } }).lean(),
    Purchase.find({ tenantId }).lean(),
    PurchaseReturn.find({ tenantId, status: { $ne: 'cancelled' } }).lean(),
    Product.find({ tenantId }).lean(),
    Category.find({ tenantId }).lean(),
    Customer.find({ tenantId }).lean(),
    Supplier.find({ tenantId }).lean(),
    Payment.find({ tenantId, status: 'completed' }).lean(),
    Expense.find({ tenantId }).lean(),
    ServiceJob.find({ tenantId })
      .populate('customerId', 'name')
      .populate({
        path: 'imeiId',
        select: 'imeiNumber purchaseItemId',
        populate: {
          path: 'purchaseItemId',
          select: 'productId',
          populate: { path: 'productId', select: 'name variant' }
        }
      })
      .sort({ createdAt: -1 })
      .lean()
  ]);

  const activeSales = sales.filter((s) => ['completed', 'partially_returned', 'returned'].includes(s.status));
  const draftSalesCount = sales.filter((s) => s.status === 'draft').length;
  const activePurchases = purchases.filter((p) => ['received', 'partially_returned', 'returned'].includes(p.status));

  const activeSaleIds = activeSales.map((s) => s._id);
  const salesReturnIds = salesReturns.map((r) => r._id);
  const allPurchaseIds = purchases.map((p) => p._id);

  const [salesItems, salesReturnItems, purchaseItems] = await Promise.all([
    activeSaleIds.length > 0 ? SalesItem.find({ salesId: { $in: activeSaleIds } }).lean() : [],
    salesReturnIds.length > 0 ? SalesReturnItem.find({ salesReturnId: { $in: salesReturnIds } }).lean() : [],
    allPurchaseIds.length > 0 ? PurchaseItem.find({ purchaseId: { $in: allPurchaseIds } }).lean() : []
  ]);

  const purchaseItemIds = purchaseItems.map((pi) => pi._id);
  const imeis = purchaseItemIds.length > 0
    ? await IMEI.find({ purchaseItemId: { $in: purchaseItemIds } }).lean()
    : [];

  const purchaseIdsForAlloc = activePurchases.map((p) => p._id);
  const completedPaymentIds = payments.map((p) => p._id);
  const purchaseReturnIdsForAlloc = purchaseReturns.map((pr) => pr._id);
  const deliveredServiceJobs = serviceJobs.filter((j) => j.status === 'delivered');
  const deliveredServiceJobIds = deliveredServiceJobs.map((j) => j._id);
  const [purchaseAllocations, completedPaymentAllocations, returnRefundAllocations, serviceJobAllocations] = await Promise.all([
    purchaseIdsForAlloc.length > 0
      ? PaymentAllocation.find({ invoiceType: 'Purchase', invoiceId: { $in: purchaseIdsForAlloc } }).lean()
      : [],
    completedPaymentIds.length > 0
      ? PaymentAllocation.find({ paymentId: { $in: completedPaymentIds } }).lean()
      : [],
    purchaseReturnIdsForAlloc.length > 0
      ? PaymentAllocation.find({ invoiceType: 'PurchaseReturn', invoiceId: { $in: purchaseReturnIdsForAlloc } }).lean()
      : [],
    deliveredServiceJobIds.length > 0
      ? PaymentAllocation.find({ invoiceType: 'ServiceJob', invoiceId: { $in: deliveredServiceJobIds } }).lean()
      : []
  ]);

  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const categoryMap = new Map(categories.map((c) => [String(c._id), c.name]));
  const salesItemMap = new Map(salesItems.map((si) => [String(si._id), si]));

  // Today's sales (YYYY-MM-DD local comparison)
  const todayStr = new Date().toISOString().slice(0, 10);
  let totalRevenue = 0;
  let outputGst = 0;
  let todaySales = 0;
  let todayInvoices = 0;
  let totalCOGS = 0;

  for (const inv of activeSales) {
    totalRevenue = round2(totalRevenue + inv.grandTotal);
    outputGst = round2(outputGst + inv.taxAmount);
    const invDateStr = inv.invoiceDate ? new Date(inv.invoiceDate).toISOString().slice(0, 10) : '';
    if (invDateStr === todayStr) {
      todaySales = round2(todaySales + inv.grandTotal);
      todayInvoices += 1;
    }
  }

  for (const si of salesItems) {
    const prod = productMap.get(String(si.productId));
    totalCOGS = round2(totalCOGS + (Number(prod?.purchasePrice) || 0) * si.quantity);
  }

  let salesReturnTotal = 0;
  for (const ret of salesReturns) {
    salesReturnTotal = round2(salesReturnTotal + ret.grandTotal);
    outputGst = round2(outputGst - ret.taxAmount);
    const retDateStr = ret.returnDate ? new Date(ret.returnDate).toISOString().slice(0, 10) : '';
    if (retDateStr === todayStr) {
      todaySales = round2(todaySales - ret.grandTotal);
    }
  }

  for (const sri of salesReturnItems) {
    const origItem = salesItemMap.get(String(sri.salesItemId));
    const prod = origItem ? productMap.get(String(origItem.productId)) : null;
    totalCOGS = round2(totalCOGS - (Number(prod?.purchasePrice) || 0) * sri.quantity);
  }

  let serviceRevenue = 0;
  let serviceCost = 0;
  let deliveredServicesCount = 0;
  for (const job of deliveredServiceJobs) {
    const rev = round2(Number(job.finalCost) || 0);
    const cost = round2(Number(job.partsCost) || 0);
    serviceRevenue = round2(serviceRevenue + rev);
    serviceCost = round2(serviceCost + cost);
    if (rev > 0) {
      deliveredServicesCount += 1;
      const doneDate = job.completedAt || job.updatedAt || job.createdAt;
      const doneDateStr = doneDate ? new Date(doneDate).toISOString().slice(0, 10) : '';
      if (doneDateStr === todayStr) {
        todaySales = round2(todaySales + rev);
      }
    }
  }
  const serviceProfit = round2(serviceRevenue - serviceCost);
  todaySales = Math.max(0, todaySales);

  const productNetSales = round2(totalRevenue - salesReturnTotal);
  const netSales = round2(productNetSales + serviceRevenue);
  const netSalesExclGst = round2(productNetSales - outputGst);
  const grossProfit = round2((netSalesExclGst - totalCOGS) + serviceProfit);

  let totalPurchases = 0;
  let inputGst = 0;
  for (const po of activePurchases) {
    totalPurchases = round2(totalPurchases + po.grandTotal);
    inputGst = round2(inputGst + po.taxAmount);
  }

  let purchaseReturnTotal = 0;
  for (const pr of purchaseReturns) {
    purchaseReturnTotal = round2(purchaseReturnTotal + pr.grandTotal);
    inputGst = round2(inputGst - pr.taxAmount);
  }

  const netPurchases = round2(totalPurchases - purchaseReturnTotal);
  const totalExpenses = round2(expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const netProfit = round2(grossProfit - totalExpenses);

  const salesReturnedBySaleId = new Map();
  const returnToSaleId = new Map();
  for (const sr of salesReturns) {
    const key = String(sr.salesId);
    salesReturnedBySaleId.set(key, round2((salesReturnedBySaleId.get(key) || 0) + sr.grandTotal));
    returnToSaleId.set(String(sr._id), key);
  }
  const salesReturnRefundAllocations = salesReturnIds.length > 0
    ? await PaymentAllocation.find({
        invoiceType: 'SalesReturn',
        invoiceId: { $in: salesReturnIds }
      }).lean()
    : [];
  const refundedBySaleId = new Map();
  for (const alloc of salesReturnRefundAllocations) {
    const saleKey = returnToSaleId.get(String(alloc.invoiceId));
    if (saleKey) {
      refundedBySaleId.set(saleKey, round2((refundedBySaleId.get(saleKey) || 0) + alloc.allocatedAmount));
    }
  }

  // Customer receivables & Supplier payables (aligned with customer/supplier balances)
  const allocatedByPaymentId = new Map();
  for (const alloc of completedPaymentAllocations) {
    const key = String(alloc.paymentId);
    allocatedByPaymentId.set(key, round2((allocatedByPaymentId.get(key) || 0) + alloc.allocatedAmount));
  }

  const unallocatedCreditByCustomerId = new Map();
  const unallocatedPaidBySupplierId = new Map();
  const unallocatedRefundBySupplierId = new Map();
  for (const pay of payments) {
    const unallocated = Math.max(0, round2(pay.amount - (allocatedByPaymentId.get(String(pay._id)) || 0)));
    if (unallocated <= 0) continue;
    const partyKey = String(pay.partyId);
    if (pay.partyType === 'Customer' && pay.paymentType === 'receipt') {
      unallocatedCreditByCustomerId.set(partyKey, round2((unallocatedCreditByCustomerId.get(partyKey) || 0) + unallocated));
    } else if (pay.partyType === 'Supplier' && pay.paymentType === 'payment') {
      unallocatedPaidBySupplierId.set(partyKey, round2((unallocatedPaidBySupplierId.get(partyKey) || 0) + unallocated));
    } else if (pay.partyType === 'Supplier' && pay.paymentType === 'receipt') {
      unallocatedRefundBySupplierId.set(partyKey, round2((unallocatedRefundBySupplierId.get(partyKey) || 0) + unallocated));
    }
  }

  const paidByServiceJobId = new Map();
  for (const alloc of serviceJobAllocations) {
    const key = String(alloc.invoiceId);
    paidByServiceJobId.set(key, round2((paidByServiceJobId.get(key) || 0) + (Number(alloc.allocatedAmount) || 0)));
  }

  const salesDueByCustomerId = new Map();
  for (const s of activeSales) {
    const saleKey = String(s._id);
    const retAmt = salesReturnedBySaleId.get(saleKey) || 0;
    const refundedAmt = refundedBySaleId.get(saleKey) || 0;
    const netDue = Math.max(0, round2(s.grandTotal - retAmt));
    const netPaid = Math.max(0, round2((Number(s.paidAmount) || 0) - refundedAmt));
    const remaining = Math.max(0, round2(netDue - netPaid));
    const custKey = String(s.customerId);
    salesDueByCustomerId.set(custKey, round2((salesDueByCustomerId.get(custKey) || 0) + remaining));
  }
  for (const job of deliveredServiceJobs) {
    const charge = round2(Number(job.finalCost) || 0);
    if (charge <= 0) continue;
    const paid = paidByServiceJobId.get(String(job._id)) || 0;
    const remaining = Math.max(0, round2(charge - paid));
    if (remaining > 0) {
      const custKey = String(job.customerId?._id || job.customerId);
      salesDueByCustomerId.set(custKey, round2((salesDueByCustomerId.get(custKey) || 0) + remaining));
    }
  }
  let totalReceivables = 0;
  for (const c of customers) {
    const custKey = String(c._id);
    const bal = round2(
      (Number(c.openingBalance) || 0) +
      (salesDueByCustomerId.get(custKey) || 0) -
      (unallocatedCreditByCustomerId.get(custKey) || 0)
    );
    totalReceivables = round2(totalReceivables + Math.max(0, bal));
  }

  const allocatedByPurchaseId = new Map();
  for (const alloc of purchaseAllocations) {
    const key = String(alloc.invoiceId);
    allocatedByPurchaseId.set(key, round2((allocatedByPurchaseId.get(key) || 0) + alloc.allocatedAmount));
  }
  const purchaseReturnedByPoId = new Map();
  const returnToPoId = new Map();
  for (const pr of purchaseReturns) {
    const poKey = String(pr.purchaseId);
    purchaseReturnedByPoId.set(poKey, round2((purchaseReturnedByPoId.get(poKey) || 0) + pr.grandTotal));
    returnToPoId.set(String(pr._id), poKey);
  }
  const refundedByPoId = new Map();
  for (const alloc of returnRefundAllocations) {
    const poKey = returnToPoId.get(String(alloc.invoiceId));
    if (poKey) {
      refundedByPoId.set(poKey, round2((refundedByPoId.get(poKey) || 0) + alloc.allocatedAmount));
    }
  }

  const purchaseNetBySupplierId = new Map();
  for (const po of activePurchases) {
    const poKey = String(po._id);
    const retAmt = purchaseReturnedByPoId.get(poKey) || 0;
    const paidAmt = allocatedByPurchaseId.get(poKey) || 0;
    const refundAmt = refundedByPoId.get(poKey) || 0;
    const netPo = round2(po.grandTotal - retAmt - paidAmt + refundAmt);
    const supKey = String(po.supplierId);
    purchaseNetBySupplierId.set(supKey, round2((purchaseNetBySupplierId.get(supKey) || 0) + netPo));
  }
  let totalPayables = 0;
  for (const s of suppliers) {
    const supKey = String(s._id);
    const bal = round2(
      (Number(s.openingBalance) || 0) +
      (purchaseNetBySupplierId.get(supKey) || 0) -
      (unallocatedPaidBySupplierId.get(supKey) || 0) +
      (unallocatedRefundBySupplierId.get(supKey) || 0)
    );
    totalPayables = round2(totalPayables + Math.max(0, bal));
  }

  // Stock valuation & low stock alerts
  let stockValue = 0;
  let totalStockUnits = 0;
  const lowStockProducts = [];

  for (const p of products) {
    const qty = Math.max(0, Number(p.currentStock) || 0);
    totalStockUnits += qty;
    stockValue = round2(stockValue + qty * (Number(p.purchasePrice) || 0));
    if (p.isActive && qty <= (Number(p.reorderLevel) || 0)) {
      lowStockProducts.push({
        id: String(p._id),
        name: p.name,
        variant: p.variant || p.sku,
        reorderLevel: p.reorderLevel,
        liveStock: qty
      });
    }
  }

  const imeisInStock = imeis.filter((i) => i.status === 'in_stock').length;
  const imeisSold = imeis.filter((i) => i.status === 'sold').length;

  const openJobsList = serviceJobs.filter((j) => !['delivered', 'cancelled'].includes(j.status));
  const activeWarranties = openJobsList.length;

  // Monthly sales & purchases trend
  const monthBuckets = new Map();
  const addMonth = (dateVal, field, val) => {
    if (!dateVal) return;
    const key = new Date(dateVal).toISOString().slice(0, 7);
    const labelDate = new Date(`${key}-01T00:00:00Z`);
    const label = labelDate.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const existing = monthBuckets.get(key) || { key, month: label, sales: 0, purchases: 0, expenses: 0 };
    existing[field] = round2(existing[field] + val);
    monthBuckets.set(key, existing);
  };

  activeSales.forEach((s) => addMonth(s.invoiceDate, 'sales', s.grandTotal));
  salesReturns.forEach((r) => addMonth(r.returnDate, 'sales', -r.grandTotal));
  deliveredServiceJobs.forEach((j) => {
    if (Number(j.finalCost) > 0) {
      addMonth(j.completedAt || j.updatedAt || j.createdAt, 'sales', Number(j.finalCost));
    }
  });
  activePurchases.forEach((p) => addMonth(p.purchaseDate, 'purchases', p.grandTotal));
  purchaseReturns.forEach((pr) => addMonth(pr.returnDate, 'purchases', -pr.grandTotal));
  expenses.forEach((e) => addMonth(e.expenseDate, 'expenses', e.amount));

  const monthlyTrend = Array.from(monthBuckets.values())
    .map((b) => ({
      ...b,
      sales: Math.max(0, b.sales),
      purchases: Math.max(0, b.purchases),
      expenses: Math.max(0, b.expenses)
    }))
    .sort((a, b) => a.key.localeCompare(b.key));

  // Net category revenue split (SalesItems minus SalesReturnItems, plus Repair & Service revenue)
  const catRev = new Map();
  for (const si of salesItems) {
    const prod = productMap.get(String(si.productId));
    const categoryName = (prod && categoryMap.get(String(prod.categoryId))) || 'Other';
    catRev.set(categoryName, round2((catRev.get(categoryName) || 0) + si.totalAmount));
  }
  for (const sri of salesReturnItems) {
    const origItem = salesItemMap.get(String(sri.salesItemId));
    const prod = origItem ? productMap.get(String(origItem.productId)) : null;
    const categoryName = (prod && categoryMap.get(String(prod.categoryId))) || 'Other';
    catRev.set(categoryName, round2((catRev.get(categoryName) || 0) - (Number(sri.totalAmount) || 0)));
  }
  if (serviceRevenue > 0) {
    catRev.set('Mobile Repairs & Service', round2((catRev.get('Mobile Repairs & Service') || 0) + serviceRevenue));
  }
  const categorySplit = Array.from(catRev.entries())
    .map(([name, value]) => ({ name, value: Math.max(0, round2(value)) }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);

  // Payment mode split for net customer collections (receipts minus customer refunds)
  const payModeMap = new Map();
  for (const pay of payments) {
    if (pay.partyType === 'Customer' && pay.paymentType === 'receipt') {
      const label = PAYMENT_MODE_LABELS[pay.paymentMode] || pay.paymentMode;
      payModeMap.set(label, round2((payModeMap.get(label) || 0) + pay.amount));
    } else if (pay.partyType === 'Customer' && pay.paymentType === 'payment') {
      const label = PAYMENT_MODE_LABELS[pay.paymentMode] || pay.paymentMode;
      payModeMap.set(label, round2((payModeMap.get(label) || 0) - pay.amount));
    }
  }
  const paymentModeSplit = Array.from(payModeMap.entries())
    .map(([name, value]) => ({ name, value: Math.max(0, round2(value)) }))
    .filter((entry) => entry.value > 0);

  // Recent 6 sales invoices
  const recentSales = sales.slice(0, 6).map((inv) => {
    const retAmt = salesReturnedBySaleId.get(String(inv._id)) || 0;
    const refundedAmt = refundedBySaleId.get(String(inv._id)) || 0;
    const netDue = Math.max(0, round2(inv.grandTotal - retAmt));
    const netPaid = Math.max(0, round2((Number(inv.paidAmount) || 0) - refundedAmt));
    const balance = inv.status === 'draft' || inv.status === 'cancelled'
      ? 0
      : Math.max(0, round2(netDue - netPaid));

    let label = PAYMENT_STATUS_LABELS[inv.paymentStatus] || 'Unpaid';
    if (inv.status === 'draft') label = 'Draft';
    else if (inv.status === 'cancelled') label = 'Cancelled';
    else if (inv.status === 'returned' || (netDue === 0 && retAmt > 0)) label = 'Returned';
    else if (balance <= 0.5 && netDue > 0) label = 'Paid';

    return {
      id: String(inv._id),
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerId?.name || 'Walk-in Customer',
      date: inv.invoiceDate,
      status: inv.status,
      payInfo: {
        grandTotal: inv.grandTotal,
        paid: netPaid,
        balance,
        label
      }
    };
  });

  // Top 4 active service jobs
  const openJobs = openJobsList.slice(0, 4).map((job) => {
    const prod = job.imeiId?.purchaseItemId?.productId;
    const productName = prod ? `${prod.name}${prod.variant ? ` (${prod.variant})` : ''}` : (job.imeiId?.imeiNumber || 'Device Repair');
    return {
      id: String(job._id),
      jobNumber: job.jobNumber,
      customerName: job.customerId?.name || 'Customer',
      productName,
      status: job.status
    };
  });

  return {
    tenant: {
      id: String(tenant._id),
      businessName: tenant.businessName,
      ownerName: tenant.ownerName,
      address: tenant.address,
      state: tenant.state,
      status: tenant.status
    },
    settings: settings
      ? {
          currency: settings.currency,
          timezone: settings.timezone,
          dateFormat: settings.dateFormat,
          invoicePrefix: settings.invoicePrefix,
          gstEnabled: settings.gstEnabled
        }
      : null,
    metrics: {
      todaySales,
      todayInvoices,
      netSales,
      totalRevenue,
      salesReturnTotal,
      serviceRevenue,
      serviceCost,
      serviceProfit,
      deliveredServicesCount,
      netPurchases,
      grossProfit,
      totalExpenses,
      netProfit,
      outputGst,
      inputGst,
      netGstPayable: round2(outputGst - inputGst),
      totalReceivables,
      totalPayables,
      stockValue,
      totalStockUnits,
      lowStockProducts,
      activeWarranties,
      confirmedSalesCount: activeSales.length,
      draftSalesCount,
      imeisInStock,
      imeisSold,
      monthlyTrend,
      categorySplit,
      paymentModeSplit
    },
    recentSales,
    openJobs
  };
}

module.exports = {
  getDashboardSummary
};
