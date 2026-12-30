import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Ban, RefreshCw, ArrowDownLeft, ArrowUpRight, Wallet, Receipt } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatINR, round2, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { SkeletonBlock } from '../../components/ui/Skeleton';
import { Select } from '../../components/ui/Select';

const EXPENSE_CATEGORIES = [
  'Shop Rent',
  'Staff Salaries',
  'Electricity & Internet',
  'Marketing & Promotion',
  'Courier & Packaging',
  'Store Maintenance',
  'Bank Charges',
  'Miscellaneous',
];

const PAYMENT_MODES = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
];

const PAYMENT_MODE_LABELS = {
  upi: 'UPI',
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  other: 'Other',
};

function extractApiError(err, fallback = 'Operation failed.') {
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message).join(' ');
  }
  return err?.message || fallback;
}

function nextDocNumber(prefix, list, field) {
  const regex = /(\d+)$/;
  let max = 0;
  for (const item of list) {
    const val = String(item[field] || '');
    const m = val.match(regex);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

async function fetchAllPages(resourceApi, baseParams = {}) {
  const firstRes = await resourceApi.list({ limit: 100, page: 1, ...baseParams });
  const rows = Array.isArray(firstRes?.data) ? [...firstRes.data] : [];
  const totalPages = firstRes?.meta?.totalPages || 1;
  if (totalPages > 1) {
    const restResponses = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, idx) =>
        resourceApi.list({ limit: 100, page: idx + 2, ...baseParams })
      )
    );
    for (const res of restResponses) {
      if (Array.isArray(res?.data)) {
        rows.push(...res.data);
      }
    }
  }
  return rows;
}

export function AccountsPage() {
  const { hasPermission, requestConfirm, notify } = useERP();
  const [tab, setTab] = useState('balances');

  const canReadPayments = hasPermission('payment', 'read');
  const canCreatePayment = hasPermission('payment', 'create');
  const canUpdatePayment = hasPermission('payment', 'update');
  const canReadExpenses = hasPermission('expense', 'read');
  const canCreateExpense = hasPermission('expense', 'create');
  const canDeleteExpense = hasPermission('expense', 'delete');
  const canReadCustomers = hasPermission('customer', 'read');
  const canReadSuppliers = hasPermission('supplier', 'read');
  const canReadSales = hasPermission('sales', 'read');
  const canReadSalesReturns = hasPermission('sales_return', 'read');
  const canReadPurchases = hasPermission('purchase', 'read');
  const canReadPurchaseReturns = hasPermission('purchase_return', 'read');
  const canReadJobs = hasPermission('service_job', 'read');

  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [sales, setSales] = useState([]);
  const [salesReturns, setSalesReturns] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [purchaseReturns, setPurchaseReturns] = useState([]);
  const [serviceJobs, setServiceJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({});
  const [payError, setPayError] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({});
  const [expError, setExpError] = useState('');
  const [expSaving, setExpSaving] = useState(false);

  const [ledgerType, setLedgerType] = useState('customer');
  const [ledgerPartyId, setLedgerPartyId] = useState('');

  const loadAccountsData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const results = await Promise.allSettled([
        canReadCustomers ? fetchAllPages(api.customers) : Promise.resolve([]),
        canReadSuppliers ? fetchAllPages(api.suppliers) : Promise.resolve([]),
        canReadPayments ? fetchAllPages(api.payments) : Promise.resolve([]),
        canReadExpenses ? fetchAllPages(api.expenses) : Promise.resolve([]),
        canReadSales ? fetchAllPages(api.sales) : Promise.resolve([]),
        canReadSalesReturns ? fetchAllPages(api.salesReturns) : Promise.resolve([]),
        canReadPurchases ? fetchAllPages(api.purchases) : Promise.resolve([]),
        canReadPurchaseReturns ? fetchAllPages(api.purchaseReturns) : Promise.resolve([]),
        canReadJobs ? fetchAllPages(api.serviceJobs) : Promise.resolve([]),
      ]);
      const custRows = results[0].status === 'fulfilled' ? results[0].value : [];
      const supRows = results[1].status === 'fulfilled' ? results[1].value : [];
      const payRows = results[2].status === 'fulfilled' ? results[2].value : [];
      const expRows = results[3].status === 'fulfilled' ? results[3].value : [];
      const saleRows = results[4].status === 'fulfilled' ? results[4].value : [];
      const srRows = results[5].status === 'fulfilled' ? results[5].value : [];
      const poRows = results[6].status === 'fulfilled' ? results[6].value : [];
      const prRows = results[7].status === 'fulfilled' ? results[7].value : [];
      const jobRows = results[8].status === 'fulfilled' ? results[8].value : [];

      const normCusts = custRows.map((c) => ({
        ...c,
        id: String(c._id),
        balance: Number(c.balance ?? c.openingBalance ?? 0),
        refundableBalance: Number(c.refundableBalance ?? 0),
        openingBalance: Number(c.openingBalance ?? 0),
      }));
      const normSups = supRows.map((s) => ({
        ...s,
        id: String(s._id),
        balance: Number(s.balance ?? s.openingBalance ?? 0),
        openingBalance: Number(s.openingBalance ?? 0),
      }));

      setCustomers(normCusts);
      setSuppliers(normSups);
      setPayments(
        payRows.map((p) => ({
          ...p,
          id: String(p._id),
          partyId: String(p.partyId?._id || p.partyId || ''),
          partyName: p.partyName || p.partyId?.name || '-',
          date: p.paymentDate ? String(p.paymentDate).slice(0, 10) : '',
          modeLabel: PAYMENT_MODE_LABELS[p.paymentMode] || p.paymentMode,
          refNumber: p.refNumber || 'On Account',
          amount: Number(p.amount || 0),
        }))
      );
      setExpenses(
        expRows.map((e) => ({
          ...e,
          id: String(e._id),
          date: e.expenseDate ? String(e.expenseDate).slice(0, 10) : '',
          modeLabel: PAYMENT_MODE_LABELS[e.paymentMode] || e.paymentMode,
          amount: Number(e.amount || 0),
        }))
      );
      setSales(
        saleRows.map((s) => ({
          ...s,
          id: String(s._id),
          customerId: String(s.customerId?._id || s.customerId || ''),
          date: s.invoiceDate ? String(s.invoiceDate).slice(0, 10) : '',
          grandTotal: Number(s.grandTotal || 0),
          balanceAmount: Number(s.balanceAmount ?? 0),
          netBalanceAmount: Number(s.netBalanceAmount ?? s.balanceAmount ?? 0),
        }))
      );
      setSalesReturns(
        srRows.map((sr) => ({
          ...sr,
          id: String(sr._id),
          salesId: String(sr.salesId?._id || sr.salesId || ''),
          invoiceNumber: sr.invoiceNumber || sr.salesId?.invoiceNumber || '-',
          customerId: String(sr.customerId || sr.salesId?.customerId?._id || sr.salesId?.customerId || ''),
          date: sr.returnDate ? String(sr.returnDate).slice(0, 10) : '',
          grandTotal: Number(sr.grandTotal || 0),
          refundedAmount: Number(sr.refundedAmount || 0),
          refundableAmount: Number(sr.refundableAmount || 0),
        }))
      );
      setPurchases(
        poRows.map((po) => ({
          ...po,
          id: String(po._id),
          supplierId: String(po.supplierId?._id || po.supplierId || ''),
          date: po.purchaseDate ? String(po.purchaseDate).slice(0, 10) : '',
          grandTotal: Number(po.grandTotal || 0),
          returnedAmount: Number(po.returnedAmount || 0),
          paidAmount: Number(po.paidAmount || 0),
          balanceAmount: Number(po.balanceAmount || 0),
        }))
      );
      setPurchaseReturns(
        prRows.map((pr) => ({
          ...pr,
          id: String(pr._id),
          purchaseId: String(pr.purchaseId?._id || pr.purchaseId || ''),
          purchaseNumber: pr.purchaseNumber || pr.purchaseId?.purchaseNumber || '-',
          supplierId: String(pr.supplierId || pr.purchaseId?.supplierId?._id || pr.purchaseId?.supplierId || ''),
          date: pr.returnDate ? String(pr.returnDate).slice(0, 10) : '',
          grandTotal: Number(pr.grandTotal || 0),
          refundedAmount: Number(pr.refundedAmount || 0),
          refundableAmount: Number(pr.refundableAmount || 0),
        }))
      );
      setServiceJobs(
        jobRows.map((j) => ({
          ...j,
          id: String(j._id),
          customerId: String(j.customerId?._id || j.customerId || ''),
          date: (j.completedAt || j.createdAt) ? String(j.completedAt || j.createdAt).slice(0, 10) : '',
          finalCost: Number(j.finalCost || 0),
          paidAmount: Number(j.paidAmount || 0),
          balanceAmount: Number(j.balanceAmount ?? 0),
        }))
      );

      setLedgerPartyId((prev) => {
        if (prev) return prev;
        if (canReadCustomers) return normCusts[0]?.id || '';
        if (canReadSuppliers) return normSups[0]?.id || '';
        return '';
      });
      const nonAuthErr = results.find((r) => r.status === 'rejected' && r.reason?.status !== 403);
      if (nonAuthErr) {
        setLoadError(extractApiError(nonAuthErr.reason, 'Failed to load accounts & payments from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [
    canReadCustomers,
    canReadSuppliers,
    canReadPayments,
    canReadExpenses,
    canReadSales,
    canReadSalesReturns,
    canReadPurchases,
    canReadPurchaseReturns,
    canReadJobs,
  ]);

  useEffect(() => {
    loadAccountsData();
  }, [loadAccountsData]);

  const customerBalances = useMemo(
    () =>
      [...customers].sort((a, b) => {
        if (b.balance !== a.balance) return b.balance - a.balance;
        return b.refundableBalance - a.refundableBalance;
      }),
    [customers]
  );

  const supplierBalances = useMemo(
    () => [...suppliers].sort((a, b) => b.balance - a.balance),
    [suppliers]
  );

  const customerReceipts = useMemo(
    () => payments.filter((p) => p.paymentType === 'receipt' && p.partyType === 'Customer'),
    [payments]
  );
  const customerRefunds = useMemo(
    () => payments.filter((p) => p.paymentType === 'payment' && p.partyType === 'Customer'),
    [payments]
  );
  const supplierPayouts = useMemo(
    () => payments.filter((p) => p.paymentType === 'payment' && p.partyType === 'Supplier'),
    [payments]
  );
  const supplierRefunds = useMemo(
    () => payments.filter((p) => p.paymentType === 'receipt' && p.partyType === 'Supplier'),
    [payments]
  );

  const totalReceivable = useMemo(
    () => round2(customerBalances.reduce((a, c) => a + Math.max(0, c.balance), 0)),
    [customerBalances]
  );
  const totalCustomerRefundable = useMemo(
    () => round2(customerBalances.reduce((a, c) => a + Math.max(0, c.refundableBalance), 0)),
    [customerBalances]
  );
  const totalPayable = useMemo(
    () => round2(supplierBalances.reduce((a, s) => a + Math.max(0, s.balance), 0)),
    [supplierBalances]
  );
  const totalSupplierRefundable = useMemo(
    () => round2(supplierBalances.reduce((a, s) => a + Math.max(0, -s.balance), 0)),
    [supplierBalances]
  );
  const totalReceived = useMemo(
    () =>
      round2(
        customerReceipts
          .filter((p) => p.status === 'completed')
          .reduce((a, p) => a + p.amount, 0)
      ),
    [customerReceipts]
  );
  const totalCustomerRefunded = useMemo(
    () =>
      round2(
        customerRefunds
          .filter((p) => p.status === 'completed')
          .reduce((a, p) => a + p.amount, 0)
      ),
    [customerRefunds]
  );
  const netCustomerCollected = useMemo(
    () => round2(Math.max(0, totalReceived - totalCustomerRefunded)),
    [totalReceived, totalCustomerRefunded]
  );
  const totalExpenses = useMemo(
    () => round2(expenses.reduce((a, e) => a + e.amount, 0)),
    [expenses]
  );

  const openPaymentModal = (type, partyId = '') => {
    setPayError('');
    const isCustomerParty = type === 'customer_receipt' || type === 'customer_refund';
    const list = isCustomerParty ? customers : suppliers;
    const defaultParty = partyId || list[0]?.id || '';
    const prefix =
      type === 'customer_receipt'
        ? 'REC/26-27/'
        : type === 'customer_refund'
          ? 'CREF/26-27/'
          : type === 'supplier_refund'
            ? 'REF/26-27/'
            : 'PAY/26-27/';
    const existingList =
      type === 'customer_receipt'
        ? customerReceipts
        : type === 'customer_refund'
          ? customerRefunds
          : type === 'supplier_refund'
            ? supplierRefunds
            : supplierPayouts;
    const matchingSupplierRefundDoc =
      type === 'supplier_refund'
        ? purchaseReturns.find((pr) => pr.supplierId === defaultParty && pr.refundableAmount > 0)
        : null;
    const matchingCustomerRefundDoc =
      type === 'customer_refund'
        ? salesReturns.find((sr) => sr.customerId === defaultParty && sr.refundableAmount > 0)
        : null;
    const matchedDoc = matchingSupplierRefundDoc || matchingCustomerRefundDoc;
    setPayForm({
      type,
      paymentNumber: nextDocNumber(prefix, existingList, 'paymentNumber'),
      partyId: defaultParty,
      refId: matchedDoc ? matchedDoc.id : '',
      date: todayISO(),
      amount: matchedDoc ? String(round2(matchedDoc.refundableAmount)) : '',
      mode: type === 'supplier_payment' ? 'bank_transfer' : 'upi',
      reference: matchedDoc ? matchedDoc.returnNumber : '',
      notes: matchingSupplierRefundDoc
        ? `Supplier refund against ${matchingSupplierRefundDoc.returnNumber}`
        : matchingCustomerRefundDoc
          ? `Customer refund against ${matchingCustomerRefundDoc.returnNumber}`
          : '',
    });
    setPayModal({ type });
  };

  const openRefs = useMemo(() => {
    if (!payModal || !payForm.partyId) return [];
    if (payForm.type === 'customer_receipt') {
      const openInvoices = sales
        .filter(
          (s) =>
            ['completed', 'partially_returned'].includes(s.status) &&
            s.customerId === payForm.partyId &&
            s.netBalanceAmount > 0 &&
            s.balanceAmount > 0
        )
        .map((s) => ({
          id: s.id,
          invoiceType: 'Sales',
          label: s.invoiceNumber,
          balance: s.netBalanceAmount,
          allocatableMax: s.balanceAmount,
        }));
      const openServiceBills = serviceJobs
        .filter(
          (j) =>
            j.status === 'delivered' &&
            j.customerId === payForm.partyId &&
            j.balanceAmount > 0
        )
        .map((j) => ({
          id: j.id,
          invoiceType: 'ServiceJob',
          label: `${j.jobNumber} (Repair)`,
          balance: j.balanceAmount,
          allocatableMax: j.balanceAmount,
        }));
      return [...openInvoices, ...openServiceBills];
    }
    if (payForm.type === 'customer_refund') {
      return salesReturns
        .filter((sr) => sr.customerId === payForm.partyId && sr.refundableAmount > 0)
        .map((sr) => ({
          id: sr.id,
          invoiceType: 'SalesReturn',
          label: `${sr.returnNumber} (${sr.invoiceNumber})`,
          balance: sr.refundableAmount,
          allocatableMax: sr.refundableAmount,
        }));
    }
    if (payForm.type === 'supplier_refund') {
      return purchaseReturns
        .filter((pr) => pr.supplierId === payForm.partyId && pr.refundableAmount > 0)
        .map((pr) => ({
          id: pr.id,
          label: `${pr.returnNumber} (${pr.purchaseNumber})`,
          balance: pr.refundableAmount,
          allocatableMax: pr.refundableAmount,
        }));
    }
    return purchases
      .filter(
        (p) =>
          ['received', 'partially_returned'].includes(p.status) &&
          p.supplierId === payForm.partyId &&
          p.balanceAmount > 0
      )
      .map((p) => ({
        id: p.id,
        label: p.purchaseNumber,
        balance: p.balanceAmount,
        allocatableMax: Math.max(0, round2(p.grandTotal - p.paidAmount)),
      }));
  }, [payModal, payForm.type, payForm.partyId, sales, salesReturns, serviceJobs, purchases, purchaseReturns]);

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    setPayError('');
    const amount = round2(Number(payForm.amount) || 0);
    if (!payForm.partyId) {
      setPayError('Select a customer or supplier.');
      return;
    }
    if (!String(payForm.paymentNumber || '').trim()) {
      setPayError('Payment reference number is required.');
      return;
    }
    if (amount <= 0) {
      setPayError('Enter a payment amount greater than zero.');
      return;
    }

    const isCustomerReceipt = payForm.type === 'customer_receipt';
    const isCustomerRefund = payForm.type === 'customer_refund';
    const isSupplierRefund = payForm.type === 'supplier_refund';
    const allocations = [];
    if (payForm.refId) {
      const refDoc = openRefs.find((r) => r.id === payForm.refId);
      if ((isSupplierRefund || isCustomerRefund) && refDoc && amount > round2(refDoc.allocatableMax)) {
        setPayError(
          `Refund amount cannot exceed remaining refundable balance (${formatINR(refDoc.allocatableMax)}).`
        );
        return;
      }
      const allocAmt = refDoc ? round2(Math.min(amount, refDoc.allocatableMax)) : amount;
      if (allocAmt > 0) {
        allocations.push({
          invoiceType:
            refDoc?.invoiceType ||
            (isCustomerReceipt
              ? 'Sales'
              : isCustomerRefund
                ? 'SalesReturn'
                : isSupplierRefund
                  ? 'PurchaseReturn'
                  : 'Purchase'),
          invoiceId: payForm.refId,
          allocatedAmount: allocAmt,
        });
      }
    }

    setPaySaving(true);
    try {
      await api.payments.create({
        paymentType: isCustomerReceipt || isSupplierRefund ? 'receipt' : 'payment',
        partyType: isCustomerReceipt || isCustomerRefund ? 'Customer' : 'Supplier',
        partyId: payForm.partyId,
        paymentNumber: String(payForm.paymentNumber).trim().toUpperCase(),
        paymentDate: payForm.date || todayISO(),
        amount,
        paymentMode: payForm.mode || 'upi',
        reference: String(payForm.reference || '').trim(),
        notes: String(payForm.notes || '').trim(),
        status: 'completed',
        allocations,
      });
      notify(
        isCustomerReceipt
          ? 'Customer receipt recorded.'
          : isCustomerRefund
            ? 'Customer refund recorded.'
            : isSupplierRefund
              ? 'Supplier refund recorded.'
              : 'Supplier payment recorded.',
        'success'
      );
      setPayModal(null);
      await loadAccountsData();
    } catch (err) {
      setPayError(extractApiError(err, 'Failed to record payment.'));
    } finally {
      setPaySaving(false);
    }
  };

  const handleCancelPayment = (row) => {
    requestConfirm({
      title: `Cancel ${row.paymentNumber}?`,
      message: `Void ${formatINR(row.amount)} entry for ${row.partyName}? Linked invoice allocations will be reversed and balances updated immediately.`,
      confirmLabel: 'Cancel Payment',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.payments.cancel(row.id);
          notify(`Payment ${row.paymentNumber} cancelled.`, 'success');
          await loadAccountsData();
        } catch (err) {
          notify(extractApiError(err, 'Failed to cancel payment.'), 'error');
        }
      },
    });
  };

  const handleExpSubmit = async (e) => {
    e.preventDefault();
    setExpError('');
    const amount = round2(Number(expForm.amount) || 0);
    if (!String(expForm.description || '').trim() || amount <= 0) {
      setExpError('Enter valid expense description and amount.');
      return;
    }

    setExpSaving(true);
    try {
      await api.expenses.create({
        category: expForm.category || 'Shop Rent',
        description: String(expForm.description).trim(),
        amount,
        paymentMode: expForm.mode || 'bank_transfer',
        paidTo: String(expForm.paidTo || '').trim(),
        reference: String(expForm.reference || '').trim(),
        expenseDate: expForm.date || todayISO(),
      });
      notify('Operating expense recorded.', 'success');
      setExpModal(false);
      await loadAccountsData();
    } catch (err) {
      setExpError(extractApiError(err, 'Failed to save expense.'));
    } finally {
      setExpSaving(false);
    }
  };

  const handleDeleteExpense = (row) => {
    requestConfirm({
      title: 'Delete expense?',
      message: `Delete "${row.description}" (${formatINR(row.amount)})?`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.expenses.remove(row.id);
          notify('Expense deleted.', 'success');
          await loadAccountsData();
        } catch (err) {
          notify(extractApiError(err, 'Failed to delete expense.'), 'error');
        }
      },
    });
  };

  // Party Ledger statement
  const ledgerRows = useMemo(() => {
    const rows = [];
    if (!ledgerPartyId) return rows;

    if (ledgerType === 'customer') {
      const cust = customers.find((c) => c.id === ledgerPartyId);
      if (cust && cust.openingBalance !== 0) {
        rows.push({
          id: 'opening',
          date: '',
          particular: 'Opening Balance',
          debit: cust.openingBalance > 0 ? cust.openingBalance : 0,
          credit: cust.openingBalance < 0 ? Math.abs(cust.openingBalance) : 0,
        });
      }

      const custSales = sales.filter(
        (s) =>
          s.customerId === ledgerPartyId &&
          ['completed', 'partially_returned', 'returned'].includes(s.status)
      );
      const custSaleMap = new Map(custSales.map((s) => [s.id, s]));

      custSales.forEach((s) =>
        rows.push({
          id: `s_${s.id}`,
          date: s.date,
          particular: `Sales Invoice ${s.invoiceNumber}`,
          debit: s.grandTotal,
          credit: 0,
        })
      );

      serviceJobs
        .filter((j) => j.customerId === ledgerPartyId && j.status === 'delivered' && j.finalCost > 0)
        .forEach((j) =>
          rows.push({
            id: `srv_${j.id}`,
            date: j.date,
            particular: `Service Job ${j.jobNumber} (Repair)`,
            debit: j.finalCost,
            credit: 0,
          })
        );

      salesReturns
        .filter((sr) => sr.status !== 'cancelled' && custSaleMap.has(sr.salesId))
        .forEach((sr) =>
          rows.push({
            id: `sr_${sr.id}`,
            date: sr.date,
            particular: `Credit Note ${sr.returnNumber} (Return)`,
            debit: 0,
            credit: sr.grandTotal,
          })
        );

      customerReceipts
        .filter((p) => p.status === 'completed' && p.partyId === ledgerPartyId)
        .forEach((p) =>
          rows.push({
            id: `p_${p.id}`,
            date: p.date,
            particular: `Receipt ${p.paymentNumber} (${p.modeLabel}${p.refNumber !== 'On Account' ? ` · ${p.refNumber}` : ''})`,
            debit: 0,
            credit: p.amount,
          })
        );

      customerRefunds
        .filter((p) => p.status === 'completed' && p.partyId === ledgerPartyId)
        .forEach((p) =>
          rows.push({
            id: `cref_${p.id}`,
            date: p.date,
            particular: `Refund Paid ${p.paymentNumber} (${p.modeLabel}${p.refNumber !== 'On Account' ? ` · ${p.refNumber}` : ''})`,
            debit: p.amount,
            credit: 0,
          })
        );
    } else {
      const sup = suppliers.find((s) => s.id === ledgerPartyId);
      if (sup && sup.openingBalance !== 0) {
        rows.push({
          id: 'opening',
          date: '',
          particular: 'Opening Balance',
          debit: sup.openingBalance < 0 ? Math.abs(sup.openingBalance) : 0,
          credit: sup.openingBalance > 0 ? sup.openingBalance : 0,
        });
      }

      const supPurchases = purchases.filter(
        (p) =>
          p.supplierId === ledgerPartyId &&
          ['received', 'partially_returned', 'returned'].includes(p.status)
      );
      const supPurchaseMap = new Map(supPurchases.map((p) => [p.id, p]));

      supPurchases.forEach((p) =>
        rows.push({
          id: `po_${p.id}`,
          date: p.date,
          particular: `Purchase Bill ${p.purchaseNumber}`,
          debit: 0,
          credit: p.grandTotal,
        })
      );

      purchaseReturns
        .filter((pr) => pr.status !== 'cancelled' && supPurchaseMap.has(pr.purchaseId))
        .forEach((pr) =>
          rows.push({
            id: `pr_${pr.id}`,
            date: pr.date,
            particular: `Debit Note ${pr.returnNumber} (Return)`,
            debit: pr.grandTotal,
            credit: 0,
          })
        );

      supplierPayouts
        .filter((p) => p.status === 'completed' && p.partyId === ledgerPartyId)
        .forEach((p) =>
          rows.push({
            id: `sp_${p.id}`,
            date: p.date,
            particular: `Payment ${p.paymentNumber} (${p.modeLabel}${p.refNumber !== 'On Account' ? ` · ${p.refNumber}` : ''})`,
            debit: p.amount,
            credit: 0,
          })
        );

      supplierRefunds
        .filter((p) => p.status === 'completed' && p.partyId === ledgerPartyId)
        .forEach((p) =>
          rows.push({
            id: `sref_${p.id}`,
            date: p.date,
            particular: `Refund Received ${p.paymentNumber} (${p.modeLabel}${p.refNumber !== 'On Account' ? ` · ${p.refNumber}` : ''})`,
            debit: 0,
            credit: p.amount,
          })
        );
    }

    rows.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    return rows.map((r) => {
      running = round2(running + (ledgerType === 'customer' ? r.debit - r.credit : r.credit - r.debit));
      return { ...r, balance: running };
    });
  }, [
    ledgerType,
    ledgerPartyId,
    customers,
    suppliers,
    sales,
    salesReturns,
    customerReceipts,
    customerRefunds,
    purchases,
    purchaseReturns,
    supplierPayouts,
    supplierRefunds,
  ]);

  const canCancelPayment = canUpdatePayment;

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canReadCustomers || canReadSuppliers) {
      list.push({ key: 'balances', label: 'Outstanding Balances' });
    }
    if (canReadPayments) {
      list.push({ key: 'receipts', label: 'Customer Receipts', count: customerReceipts.length });
      list.push({ key: 'cust_refunds', label: 'Customer Refunds', count: customerRefunds.length });
      list.push({ key: 'payouts', label: 'Supplier Payments', count: supplierPayouts.length });
      list.push({ key: 'refunds', label: 'Supplier Refunds', count: supplierRefunds.length });
    }
    if (canReadExpenses) {
      list.push({ key: 'expenses', label: 'Expenses', count: expenses.length });
    }
    if (canReadCustomers || canReadSuppliers) {
      list.push({ key: 'ledger', label: 'Party Ledger' });
    }
    return list;
  }, [
    canReadCustomers,
    canReadSuppliers,
    canReadPayments,
    canReadExpenses,
    customerReceipts.length,
    customerRefunds.length,
    supplierPayouts.length,
    supplierRefunds.length,
    expenses.length,
  ]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === tab)) {
      setTab(visibleTabs[0].key);
    }
  }, [visibleTabs, tab]);

  useEffect(() => {
    if (!canReadCustomers && canReadSuppliers && ledgerType === 'customer') {
      setLedgerType('supplier');
      setLedgerPartyId(suppliers[0]?.id || '');
    } else if (canReadCustomers && !canReadSuppliers && ledgerType === 'supplier') {
      setLedgerType('customer');
      setLedgerPartyId(customers[0]?.id || '');
    }
  }, [canReadCustomers, canReadSuppliers, ledgerType, customers, suppliers]);

  return (
    <div>
      <PageHeader
        title="Accounts & Payments"
        subtitle="Track customer receipts, supplier payouts, outstanding balances, store expenses, and party ledgers"
        tabs={visibleTabs}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAccountsData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canCreatePayment && canReadCustomers && totalCustomerRefundable > 0 && (
              <button
                type="button"
                onClick={() => openPaymentModal('customer_refund')}
                className="px-3.5 min-h-[40px] text-[13px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer transition-colors"
              >
                Pay Refund
              </button>
            )}
            {canCreatePayment && canReadSuppliers && (
              <button
                type="button"
                onClick={() => openPaymentModal('supplier_payment')}
                className="px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Pay Supplier
              </button>
            )}
            {canCreateExpense && (
              <button
                type="button"
                onClick={() => {
                  setExpError('');
                  setExpForm({
                    date: todayISO(),
                    category: 'Shop Rent',
                    description: '',
                    amount: '',
                    mode: 'bank_transfer',
                    paidTo: '',
                    reference: '',
                  });
                  setExpModal(true);
                }}
                className="px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Log Expense
              </button>
            )}
            {canCreatePayment && (canReadCustomers || canReadSuppliers) && (
              <button
                type="button"
                onClick={() => openPaymentModal(canReadCustomers ? 'customer_receipt' : 'supplier_refund')}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                Receive Payment
              </button>
            )}
          </div>
        }
      />

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadAccountsData}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        {canReadCustomers && (
          <StatCard
            label="Total Receivables"
            value={formatINR(totalReceivable)}
            subtext="Pending from customers"
            icon={ArrowDownLeft}
            tone="danger"
            loading={loading && payments.length === 0 && customers.length === 0}
          />
        )}
        {canReadSuppliers && (
          <StatCard
            label="Total Payables"
            value={formatINR(totalPayable)}
            subtext="Owed to suppliers"
            icon={ArrowUpRight}
            tone="warning"
            loading={loading && payments.length === 0 && suppliers.length === 0}
          />
        )}
        {canReadPayments && (
          <StatCard
            label="Collections Recorded"
            value={formatINR(netCustomerCollected)}
            subtext={
              totalCustomerRefunded > 0
                ? `Net after ${formatINR(totalCustomerRefunded)} customer refunds`
                : 'Customer receipts'
            }
            icon={Wallet}
            tone="success"
            loading={loading && payments.length === 0}
          />
        )}
        {canReadExpenses && (
          <StatCard
            label="Operating Expenses"
            value={formatINR(totalExpenses)}
            subtext={`${expenses.length} entries`}
            icon={Receipt}
            tone="neutral"
            loading={loading && expenses.length === 0}
          />
        )}
      </div>

      {tab === 'balances' && (canReadCustomers || canReadSuppliers) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {canReadCustomers && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/50">
              <h2 className="text-[15px] font-semibold text-slate-900">Customer Receivables &amp; Refunds</h2>
              <div className="flex items-center gap-2 text-[13px] font-semibold tabular-nums">
                {totalCustomerRefundable > 0 && (
                  <span className="text-emerald-700">Refund Due {formatINR(totalCustomerRefundable)}</span>
                )}
                <span className="text-red-700">{formatINR(totalReceivable)}</span>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {loading ? (
                <div className="p-4 space-y-3">
                  <SkeletonBlock className="h-11 w-full rounded-lg" />
                  <SkeletonBlock className="h-11 w-full rounded-lg" />
                </div>
              ) : customerBalances.filter((c) => c.balance > 0 || c.refundableBalance > 0).length === 0 ? (
                <div className="p-6 text-center text-[13.5px] text-slate-500">All customer accounts are settled.</div>
              ) : (
                customerBalances
                  .filter((c) => c.balance > 0 || c.refundableBalance > 0)
                  .map((c) => (
                    <div key={c.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-slate-900 truncate">{c.name}</div>
                        <div className="text-[12px] font-mono text-slate-500">{c.phone}</div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                        {c.refundableBalance > 0 && (
                          <div className="flex items-center gap-2">
                            <span className="text-[13.5px] font-semibold text-emerald-700 tabular-nums">
                              {formatINR(c.refundableBalance)} CR
                            </span>
                            {canCreatePayment && (
                              <button
                                type="button"
                                onClick={() => openPaymentModal('customer_refund', c.id)}
                                className="px-2.5 py-1 text-[12.5px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md cursor-pointer transition-colors"
                              >
                                Pay Refund
                              </button>
                            )}
                          </div>
                        )}
                        {c.balance > 0 && (
                          <div className="flex items-center gap-2">
                            <span className="text-[14px] font-semibold text-red-700 tabular-nums">{formatINR(c.balance)}</span>
                            {canCreatePayment && (
                              <button
                                type="button"
                                onClick={() => openPaymentModal('customer_receipt', c.id)}
                                className="px-2.5 py-1 text-[12.5px] font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer transition-colors"
                              >
                                Collect
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
          )}

          {canReadSuppliers && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/50">
              <h2 className="text-[15px] font-semibold text-slate-900">Supplier Payables &amp; Refunds</h2>
              <div className="flex items-center gap-2 text-[13px] font-semibold tabular-nums">
                {totalSupplierRefundable > 0 && (
                  <span className="text-emerald-700">Refund Due {formatINR(totalSupplierRefundable)}</span>
                )}
                <span className="text-amber-700">{formatINR(totalPayable)}</span>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {loading ? (
                <div className="p-4 space-y-3">
                  <SkeletonBlock className="h-11 w-full rounded-lg" />
                  <SkeletonBlock className="h-11 w-full rounded-lg" />
                </div>
              ) : supplierBalances.filter((s) => s.balance !== 0).length === 0 ? (
                <div className="p-6 text-center text-[13.5px] text-slate-500">All supplier accounts are settled.</div>
              ) : (
                supplierBalances
                  .filter((s) => s.balance !== 0)
                  .map((s) => {
                    const isRefundDue = s.balance < 0;
                    return (
                      <div key={s.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-slate-900 truncate">{s.name}</div>
                          <div className="text-[12px] text-slate-500 truncate">
                            {isRefundDue ? 'Overpaid / Debit Note refund due from supplier' : s.state || 'Store Supplier'}
                            {!isRefundDue && s.paymentTerms ? ` · Terms: ${s.paymentTerms}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`text-[14px] font-semibold tabular-nums ${
                              isRefundDue ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isRefundDue ? `${formatINR(Math.abs(s.balance))} CR` : formatINR(s.balance)}
                          </span>
                          {canCreatePayment && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(isRefundDue ? 'supplier_refund' : 'supplier_payment', s.id)}
                              className={`px-2.5 py-1 text-[12.5px] font-semibold rounded-md cursor-pointer transition-colors ${
                                isRefundDue
                                  ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                  : 'text-[#2563EB] bg-blue-50 hover:bg-blue-100'
                              }`}
                            >
                              {isRefundDue ? 'Receive Refund' : 'Pay'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
          )}
        </div>
      )}

      {(tab === 'receipts' || tab === 'cust_refunds' || tab === 'payouts' || tab === 'refunds') && canReadPayments && (
        <DataTable
          data={
            tab === 'receipts'
              ? customerReceipts
              : tab === 'cust_refunds'
                ? customerRefunds
                : tab === 'refunds'
                  ? supplierRefunds
                  : supplierPayouts
          }
          loading={loading}
          searchPlaceholder="Search payment no, party, linked doc, txn ref..."
          searchKeys={['paymentNumber', 'partyName', 'refNumber', 'modeLabel', 'reference', 'notes']}
          emptyTitle={
            loading
              ? 'Loading payments...'
              : tab === 'refunds'
                ? 'No supplier refunds recorded yet'
                : tab === 'cust_refunds'
                  ? 'No customer refunds recorded yet'
                  : 'No payments recorded yet'
          }
          emptyDescription={
            loading
              ? 'Fetching payment records from MongoDB.'
              : tab === 'receipts'
                ? 'Click "+ Receive Payment" to record a customer receipt.'
                : tab === 'cust_refunds'
                  ? 'Customer refunds paid against returned invoices / Credit Notes will appear here.'
                  : tab === 'refunds'
                    ? 'Receive a supplier refund against an overpaid Purchase Return (Debit Note) using "Receive Refund" or "+ Receive Payment".'
                    : 'Click "Pay Supplier" to record a supplier payout.'
          }
          filters={[
            {
              key: 'paymentMode',
              label: 'Mode',
              options: PAYMENT_MODES,
            },
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'completed', label: 'Completed' },
                { value: 'pending', label: 'Pending' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
          ]}
          columns={[
            {
              key: 'paymentNumber',
              label: 'Receipt / Voucher',
              render: (r) => (
                <div>
                  <div className="font-mono text-[12px] font-medium text-slate-900 md:whitespace-nowrap">{r.paymentNumber}</div>
                  <div className="text-[11px] text-slate-500 md:whitespace-nowrap">{formatDate(r.paymentDate)}</div>
                </div>
              ),
            },
            { key: 'partyName', label: tab === 'receipts' || tab === 'cust_refunds' ? 'Customer' : 'Supplier', render: (r) => <span className="font-medium text-slate-900">{r.partyName}</span> },
            { key: 'refNumber', label: 'Against Doc', cellClassName: 'font-mono text-[12px] text-[#2563EB]' },
            { key: 'modeLabel', label: 'Mode' },
            { key: 'reference', label: 'Txn Ref', cellClassName: 'font-mono text-[12px] text-slate-600', render: (r) => r.reference || '-' },
            { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.amount)}</span> },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) =>
                canCancelPayment && r.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleCancelPayment(r)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Cancel & reverse payment"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                ),
            },
          ]}
        />
      )}

      {tab === 'expenses' && canReadExpenses && (
        <DataTable
          data={expenses}
          loading={loading}
          searchPlaceholder="Search expense description, category, payee..."
          searchKeys={['category', 'description', 'paidTo', 'reference']}
          emptyTitle={loading ? 'Loading expenses...' : 'No operating expenses recorded'}
          emptyDescription={
            loading
              ? 'Fetching store expenses from MongoDB.'
              : 'Click "Log Expense" to record rent, salaries, electricity, or other shop expenses.'
          }
          filters={[
            {
              key: 'category',
              label: 'Category',
              options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
            },
          ]}
          columns={[
            { key: 'date', label: 'Date', cellClassName: 'md:whitespace-nowrap', render: (r) => formatDate(r.expenseDate) },
            { key: 'category', label: 'Category', render: (r) => <span className="font-medium text-slate-900">{r.category}</span> },
            { key: 'description', label: 'Description' },
            { key: 'paidTo', label: 'Paid To', render: (r) => r.paidTo || '-' },
            { key: 'modeLabel', label: 'Mode' },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.amount)}</span> },
            {
              key: 'actions',
              label: '',
              sortable: false,
              align: 'right',
              render: (r) =>
                canDeleteExpense && (
                  <button
                    type="button"
                    onClick={() => handleDeleteExpense(r)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete expense"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ),
            },
          ]}
        />
      )}

      {tab === 'ledger' && (canReadCustomers || canReadSuppliers) && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3 bg-slate-50/40">
            <Select
              value={ledgerType}
              onChange={(e) => {
                const t = e.target.value;
                setLedgerType(t);
                setLedgerPartyId(t === 'customer' ? customers[0]?.id || '' : suppliers[0]?.id || '');
              }}
              className="h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white w-full sm:w-auto"
            >
              {canReadCustomers && <option value="customer">Customer Ledger</option>}
              {canReadSuppliers && <option value="supplier">Supplier Ledger</option>}
            </Select>
            <Select
              value={ledgerPartyId}
              onChange={(e) => setLedgerPartyId(e.target.value)}
              className="h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white w-full sm:w-auto sm:min-w-[240px]"
            >
              <option value="">-- Select {ledgerType === 'customer' ? 'Customer' : 'Supplier'} --</option>
              {(ledgerType === 'customer' ? customers : suppliers).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </div>
          <div className="md:hidden divide-y divide-slate-100 tabular-nums">
            {ledgerRows.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13.5px] text-slate-500">
                No transactions recorded for this party yet.
              </div>
            ) : (
              ledgerRows.map((r) => (
                <div key={r.id} className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[13.5px] font-medium text-slate-900">{r.particular}</div>
                    <div className="text-[13.5px] font-bold text-slate-900 shrink-0">
                      {r.balance < 0 ? `${formatINR(Math.abs(r.balance))} CR` : formatINR(r.balance)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-slate-500">
                    <span>{r.date ? formatDate(r.date) : 'Opening'}</span>
                    <div className="flex items-center gap-3">
                      {r.debit > 0 && <span>Dr: {formatINR(r.debit)}</span>}
                      {r.credit > 0 && <span>Cr: {formatINR(r.credit)}</span>}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Particulars</th>
                  <th className="px-4 py-3 text-right">Debit (₹)</th>
                  <th className="px-4 py-3 text-right">Credit (₹)</th>
                  <th className="px-4 py-3 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {ledgerRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No transactions recorded for this party yet.
                    </td>
                  </tr>
                ) : (
                  ledgerRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.date ? formatDate(r.date) : '—'}</td>
                      <td className="px-4 py-3 text-slate-900">{r.particular}</td>
                      <td className="px-4 py-3 text-right">{r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                      <td className="px-4 py-3 text-right">{r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {r.balance < 0 ? `${formatINR(Math.abs(r.balance))} CR` : formatINR(r.balance)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      <Modal
        open={Boolean(payModal)}
        onClose={() => {
          if (!paySaving) setPayModal(null);
        }}
        title={
          payForm.type === 'customer_receipt'
            ? 'Record Customer Receipt'
            : payForm.type === 'customer_refund'
              ? 'Pay Customer Refund'
              : payForm.type === 'supplier_refund'
                ? 'Receive Supplier Refund'
                : 'Record Supplier Payment'
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPayModal(null)}
              disabled={paySaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="pay-form"
              disabled={paySaving}
              className={`px-4 py-2 text-[13px] font-medium text-white rounded-lg cursor-pointer disabled:opacity-60 ${
                payForm.type === 'supplier_refund'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : payForm.type === 'customer_refund'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-[#1D4ED8]'
              }`}
            >
              {paySaving
                ? 'Saving...'
                : payForm.type === 'customer_refund'
                  ? 'Pay Refund'
                  : payForm.type === 'supplier_refund'
                    ? 'Save Refund'
                    : 'Save Payment'}
            </button>
          </>
        }
      >
        <form id="pay-form" onSubmit={handlePaySubmit} className="space-y-3.5">
          {payError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {payError}
            </div>
          )}
          {(payForm.type === 'customer_receipt' || payForm.type === 'supplier_refund') && canReadCustomers && canReadSuppliers && (
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => openPaymentModal('customer_receipt')}
                className={`py-1.5 text-[12px] font-semibold rounded-md cursor-pointer transition-colors ${
                  payForm.type === 'customer_receipt'
                    ? 'bg-white text-[#1D4ED8] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                From Customer
              </button>
              <button
                type="button"
                onClick={() => openPaymentModal('supplier_refund')}
                className={`py-1.5 text-[12px] font-semibold rounded-md cursor-pointer transition-colors ${
                  payForm.type === 'supplier_refund'
                    ? 'bg-white text-emerald-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Supplier Refund
              </button>
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">
              {payForm.type === 'supplier_refund'
                ? 'Refund Receipt No. *'
                : payForm.type === 'customer_refund'
                  ? 'Refund Voucher No. *'
                  : 'Voucher / Payment No. *'}
            </label>
            <input
              type="text"
              required
              value={payForm.paymentNumber || ''}
              onChange={(e) => setPayForm({ ...payForm, paymentNumber: e.target.value.toUpperCase() })}
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">
              {payForm.type === 'customer_receipt' || payForm.type === 'customer_refund' ? 'Customer *' : 'Supplier *'}
            </label>
            <Select
              value={payForm.partyId || ''}
              onChange={(e) => {
                const nextPartyId = e.target.value;
                const matchedSupplierRefund =
                  payForm.type === 'supplier_refund'
                    ? purchaseReturns.find((pr) => pr.supplierId === nextPartyId && pr.refundableAmount > 0)
                    : null;
                const matchedCustomerRefund =
                  payForm.type === 'customer_refund'
                    ? salesReturns.find((sr) => sr.customerId === nextPartyId && sr.refundableAmount > 0)
                    : null;
                const matchedRefund = matchedSupplierRefund || matchedCustomerRefund;
                setPayForm({
                  ...payForm,
                  partyId: nextPartyId,
                  refId: matchedRefund ? matchedRefund.id : '',
                  amount: matchedRefund ? String(round2(matchedRefund.refundableAmount)) : '',
                  reference: matchedRefund ? matchedRefund.returnNumber : '',
                  notes: matchedSupplierRefund
                    ? `Supplier refund against ${matchedSupplierRefund.returnNumber}`
                    : matchedCustomerRefund
                      ? `Customer refund against ${matchedCustomerRefund.returnNumber}`
                      : '',
                });
              }}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Select Party --</option>
              {(payForm.type === 'customer_receipt' || payForm.type === 'customer_refund' ? customers : suppliers).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">
              {payForm.type === 'supplier_refund'
                ? 'Link to Debit Note (Optional)'
                : payForm.type === 'customer_refund'
                  ? 'Link to Credit Note (Optional)'
                  : 'Link to Open Document (Optional)'}
            </label>
            <Select
              value={payForm.refId || ''}
              onChange={(e) => {
                const ref = openRefs.find((r) => r.id === e.target.value);
                setPayForm({ ...payForm, refId: e.target.value, amount: ref ? ref.balance : payForm.amount });
              }}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option value="">On Account / Unallocated</option>
              {openRefs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} — {payForm.type === 'supplier_refund' || payForm.type === 'customer_refund' ? 'Refund Due' : 'Due'} {formatINR(r.balance)}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={payForm.amount || ''}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={payForm.date || todayISO()}
                onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Mode</label>
              <Select
                value={payForm.mode || 'upi'}
                onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Txn Reference</label>
              <input
                type="text"
                value={payForm.reference || ''}
                onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Expense Modal */}
      <Modal
        open={expModal}
        onClose={() => {
          if (!expSaving) setExpModal(false);
        }}
        title="Log Operating Expense"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setExpModal(false)}
              disabled={expSaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="exp-form"
              disabled={expSaving}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {expSaving ? 'Saving...' : 'Save Expense'}
            </button>
          </>
        }
      >
        <form id="exp-form" onSubmit={handleExpSubmit} className="space-y-3">
          {expError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {expError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Category</label>
              <Select
                value={expForm.category || 'Shop Rent'}
                onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                className="w-full h-9.5 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={expForm.date || todayISO()}
                onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                className="w-full h-9 px-2 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Description *</label>
            <input
              type="text"
              required
              value={expForm.description || ''}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={expForm.amount || ''}
                onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Mode</label>
              <Select
                value={expForm.mode || 'bank_transfer'}
                onChange={(e) => setExpForm({ ...expForm, mode: e.target.value })}
                className="w-full h-9.5 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Paid To</label>
            <input
              type="text"
              value={expForm.paidTo || ''}
              onChange={(e) => setExpForm({ ...expForm, paidTo: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
