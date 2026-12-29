import { calculateDocumentTotals } from '../utils/gst';
import { round2, todayISO } from '../utils/format';

export function getInvoiceTotals(invoice, settings) {
  return calculateDocumentTotals(
    invoice?.items || [],
    settings?.stateCode || '08',
    invoice?.placeOfSupplyStateCode || settings?.stateCode || '08',
    invoice?.extraDiscount || 0
  );
}

export function getPurchaseTotals(purchase, settings) {
  return calculateDocumentTotals(
    purchase?.items || [],
    settings?.stateCode || '08',
    purchase?.supplierStateCode || settings?.stateCode || '08',
    purchase?.extraDiscount || 0
  );
}

export function getReturnTotals(ret, settings, partyStateCode) {
  return calculateDocumentTotals(
    ret?.items || [],
    settings?.stateCode || '08',
    partyStateCode || ret?.placeOfSupplyStateCode || ret?.supplierStateCode || settings?.stateCode || '08',
    0
  );
}

export function getInvoicePaymentStatus(invoice, payments, salesReturns, settings) {
  if (invoice.status === 'draft') {
    const totals = getInvoiceTotals(invoice, settings);
    return { grandTotal: totals.grandTotal, returned: 0, paid: 0, balance: 0, label: 'Draft' };
  }
  if (invoice.status === 'cancelled') {
    const totals = getInvoiceTotals(invoice, settings);
    return { grandTotal: totals.grandTotal, returned: 0, paid: 0, balance: 0, label: 'Cancelled' };
  }

  const totals = getInvoiceTotals(invoice, settings);
  const paid = round2(
    payments
      .filter((p) => p.type === 'customer_receipt' && p.refId === invoice.id)
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
  );
  const returned = round2(
    salesReturns
      .filter((r) => r.invoiceId === invoice.id && r.status !== 'cancelled')
      .reduce((acc, r) => acc + getReturnTotals(r, settings, invoice.placeOfSupplyStateCode).grandTotal, 0)
  );
  const netDue = Math.max(0, round2(totals.grandTotal - returned));
  const balance = Math.max(0, round2(netDue - paid));

  let label = 'Unpaid';
  if (netDue === 0 && returned > 0) label = 'Returned';
  else if (balance <= 0.5) label = 'Paid';
  else if (paid > 0) label = 'Partial';

  return { grandTotal: totals.grandTotal, returned, netDue, paid, balance, label };
}

export function getPurchasePaymentStatus(purchase, payments, purchaseReturns, settings) {
  if (purchase.status === 'draft') {
    const totals = getPurchaseTotals(purchase, settings);
    return { grandTotal: totals.grandTotal, returned: 0, paid: 0, balance: 0, label: 'Draft' };
  }
  if (purchase.status === 'cancelled') {
    const totals = getPurchaseTotals(purchase, settings);
    return { grandTotal: totals.grandTotal, returned: 0, paid: 0, balance: 0, label: 'Cancelled' };
  }

  const totals = getPurchaseTotals(purchase, settings);
  const paid = round2(
    payments
      .filter((p) => p.type === 'supplier_payment' && p.refId === purchase.id)
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
  );
  const returned = round2(
    purchaseReturns
      .filter((r) => r.purchaseId === purchase.id && r.status !== 'cancelled')
      .reduce((acc, r) => acc + getReturnTotals(r, settings, purchase.supplierStateCode).grandTotal, 0)
  );
  const netDue = Math.max(0, round2(totals.grandTotal - returned));
  const balance = Math.max(0, round2(netDue - paid));

  let label = 'Unpaid';
  if (netDue === 0 && returned > 0) label = 'Returned';
  else if (balance <= 0.5) label = 'Paid';
  else if (paid > 0) label = 'Partial';

  return { grandTotal: totals.grandTotal, returned, netDue, paid, balance, label };
}

export function getProductLiveStock(product, imeis) {
  if (product.trackImei) {
    return imeis.filter((im) => im.productId === product.id && im.status === 'in_stock').length;
  }
  return Math.max(0, Number(product.stockQty) || 0);
}

export function getCustomerBalance(customerId, state) {
  const customer = state.customers.find((c) => c.id === customerId);
  const opening = Number(customer?.openingBalance) || 0;
  const billed = state.sales
    .filter((s) => s.customerId === customerId && s.status === 'confirmed')
    .reduce((acc, s) => acc + getInvoiceTotals(s, state.settings).grandTotal, 0);
  const returned = state.salesReturns
    .filter((r) => r.customerId === customerId && r.status !== 'cancelled')
    .reduce((acc, r) => acc + getReturnTotals(r, state.settings, r.placeOfSupplyStateCode).grandTotal, 0);
  const received = state.payments
    .filter((p) => p.type === 'customer_receipt' && p.partyId === customerId)
    .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  return round2(opening + billed - returned - received);
}

export function getSupplierBalance(supplierId, state) {
  const supplier = state.suppliers.find((s) => s.id === supplierId);
  const opening = Number(supplier?.openingBalance) || 0;
  const billed = state.purchases
    .filter((p) => p.supplierId === supplierId && p.status === 'confirmed')
    .reduce((acc, p) => acc + getPurchaseTotals(p, state.settings).grandTotal, 0);
  const returned = state.purchaseReturns
    .filter((r) => r.supplierId === supplierId && r.status !== 'cancelled')
    .reduce((acc, r) => acc + getReturnTotals(r, state.settings, r.supplierStateCode).grandTotal, 0);
  const paid = state.payments
    .filter((p) => p.type === 'supplier_payment' && p.partyId === supplierId)
    .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  return round2(opening + billed - returned - paid);
}

export function computeDashboardMetrics(state) {
  const today = todayISO();
  const confirmedSales = state.sales.filter((s) => s.status === 'confirmed');
  const confirmedPurchases = state.purchases.filter((p) => p.status === 'confirmed');

  let totalRevenue = 0;
  let totalCOGS = 0;
  let outputGst = 0;
  let todaySales = 0;
  let todayInvoices = 0;

  const productMap = new Map(state.products.map((p) => [p.id, p]));

  confirmedSales.forEach((inv) => {
    const totals = getInvoiceTotals(inv, state.settings);
    totalRevenue = round2(totalRevenue + totals.grandTotal);
    outputGst = round2(outputGst + totals.taxTotal);
    if (inv.date === today) {
      todaySales = round2(todaySales + totals.grandTotal);
      todayInvoices += 1;
    }
    inv.items.forEach((item) => {
      const prod = productMap.get(item.productId);
      const cost = Number(prod?.purchasePrice) || 0;
      totalCOGS = round2(totalCOGS + cost * (Number(item.qty) || 0));
    });
  });

  const salesReturnTotal = state.salesReturns
    .filter((r) => r.status !== 'cancelled')
    .reduce((acc, r) => {
      const t = getReturnTotals(r, state.settings, r.placeOfSupplyStateCode);
      totalCOGS = round2(
        totalCOGS -
          r.items.reduce((c, it) => c + (Number(productMap.get(it.productId)?.purchasePrice) || 0) * (Number(it.qty) || 0), 0)
      );
      outputGst = round2(outputGst - t.taxTotal);
      return acc + t.grandTotal;
    }, 0);

  const netSales = round2(totalRevenue - salesReturnTotal);
  const netSalesExclGst = round2(netSales - outputGst);

  let totalPurchases = 0;
  let inputGst = 0;
  confirmedPurchases.forEach((po) => {
    const totals = getPurchaseTotals(po, state.settings);
    totalPurchases = round2(totalPurchases + totals.grandTotal);
    inputGst = round2(inputGst + totals.taxTotal);
  });

  const purchaseReturnTotal = state.purchaseReturns
    .filter((r) => r.status !== 'cancelled')
    .reduce((acc, r) => {
      const t = getReturnTotals(r, state.settings, r.supplierStateCode);
      inputGst = round2(inputGst - t.taxTotal);
      return acc + t.grandTotal;
    }, 0);

  const netPurchases = round2(totalPurchases - purchaseReturnTotal);
  const grossProfit = round2(netSalesExclGst - totalCOGS);
  const totalExpenses = round2(state.expenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0));
  const netProfit = round2(grossProfit - totalExpenses);

  const totalReceivables = round2(
    state.customers.reduce((acc, c) => acc + Math.max(0, getCustomerBalance(c.id, state)), 0)
  );
  const totalPayables = round2(
    state.suppliers.reduce((acc, s) => acc + Math.max(0, getSupplierBalance(s.id, state)), 0)
  );

  let stockValue = 0;
  let totalStockUnits = 0;
  const lowStockProducts = [];

  state.products.forEach((p) => {
    const qty = getProductLiveStock(p, state.imeis);
    totalStockUnits += qty;
    stockValue = round2(stockValue + qty * (Number(p.purchasePrice) || 0));
    if (p.active && qty <= (Number(p.reorderLevel) || 0)) {
      lowStockProducts.push({ ...p, liveStock: qty });
    }
  });

  const activeWarranties = state.warranties.filter(
    (w) => !['Delivered', 'Replaced', 'Cancelled'].includes(w.status)
  ).length;

  // Monthly sales & purchases trend
  const monthBuckets = new Map();
  const addMonth = (dateStr, field, val) => {
    if (!dateStr) return;
    const key = dateStr.slice(0, 7);
    const labelDate = new Date(`${key}-01`);
    const label = labelDate.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const existing = monthBuckets.get(key) || { key, month: label, sales: 0, purchases: 0, expenses: 0 };
    existing[field] = round2(existing[field] + val);
    monthBuckets.set(key, existing);
  };

  confirmedSales.forEach((s) => addMonth(s.date, 'sales', getInvoiceTotals(s, state.settings).grandTotal));
  confirmedPurchases.forEach((p) => addMonth(p.date, 'purchases', getPurchaseTotals(p, state.settings).grandTotal));
  state.expenses.forEach((e) => addMonth(e.date, 'expenses', Number(e.amount) || 0));

  const monthlyTrend = Array.from(monthBuckets.values()).sort((a, b) => a.key.localeCompare(b.key));

  // Category revenue split
  const categoryMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const catRev = new Map();
  confirmedSales.forEach((s) => {
    const totals = getInvoiceTotals(s, state.settings);
    totals.items.forEach((it) => {
      const prod = productMap.get(it.productId);
      const cname = categoryMap.get(prod?.categoryId) || 'Other';
      catRev.set(cname, round2((catRev.get(cname) || 0) + it.total));
    });
  });
  const categorySplit = Array.from(catRev.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  // Payment mode split
  const payModeMap = new Map();
  state.payments
    .filter((p) => p.type === 'customer_receipt')
    .forEach((p) => {
      payModeMap.set(p.mode, round2((payModeMap.get(p.mode) || 0) + (Number(p.amount) || 0)));
    });
  const paymentModeSplit = Array.from(payModeMap.entries()).map(([name, value]) => ({ name, value }));

  return {
    todaySales,
    todayInvoices,
    netSales,
    totalRevenue,
    salesReturnTotal,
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
    confirmedSalesCount: confirmedSales.length,
    draftSalesCount: state.sales.filter((s) => s.status === 'draft').length,
    imeisInStock: state.imeis.filter((i) => i.status === 'in_stock').length,
    imeisSold: state.imeis.filter((i) => i.status === 'sold').length,
    monthlyTrend,
    categorySplit,
    paymentModeSplit,
  };
}
