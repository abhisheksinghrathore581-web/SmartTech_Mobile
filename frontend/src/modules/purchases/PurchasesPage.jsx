import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  Eye,
  Pencil,
  RotateCcw,
  Ban,
  RefreshCw,
  ShoppingBag,
  Wallet,
  IndianRupee,
  ArrowDownLeft,
  Upload,
  Download,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatINR, INDIAN_STATES, round2, todayISO } from '../../utils/format';
import { calculateDocumentTotals, generateValidIMEI, isValidIMEI } from '../../utils/gst';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { StatCard } from '../../components/ui/StatCard';
import { Select } from '../../components/ui/Select';

const PAYMENT_MODES = [
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
];

function extractApiError(err, fallback = 'Operation failed.') {
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message).join(' ');
  }
  return err?.message || fallback;
}

function parseImeiImportText(rawText) {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { validImeis: [], duplicatesRemoved: 0, invalidCount: 0 };
  }

  const splitRow = (line) =>
    line
      .split(/[,\t;]+/)
      .map((cell) => cell.replace(/^["']+|["']+$/g, '').trim());

  const firstCells = splitRow(lines[0]);
  const headerColIdx = firstCells.findIndex((c) => /^imei([_\s-]?(no|num|number))?$/i.test(c));
  const looksLikeHeaderRow =
    headerColIdx !== -1 ||
    firstCells.every((c) => c === '' || /[a-z]/i.test(c));

  const startRow = looksLikeHeaderRow ? 1 : 0;
  const seen = new Set();
  const validImeis = [];
  let duplicatesRemoved = 0;
  let invalidCount = 0;

  for (let r = startRow; r < lines.length; r += 1) {
    const cells = splitRow(lines[r]);
    if (headerColIdx !== -1) {
      const candidate = (cells[headerColIdx] || '').replace(/\s+/g, '');
      if (!candidate) continue;
      if (isValidIMEI(candidate)) {
        if (seen.has(candidate)) {
          duplicatesRemoved += 1;
        } else {
          seen.add(candidate);
          validImeis.push(candidate);
        }
      } else {
        invalidCount += 1;
      }
      continue;
    }

    const tokens = lines[r]
      .split(/[,\t;\s]+/)
      .map((t) => t.replace(/^["']+|["']+$/g, '').trim())
      .filter(Boolean);

    let rowHadValid = false;
    let rowHadDigitAttempt = false;
    for (const token of tokens) {
      if (isValidIMEI(token)) {
        rowHadValid = true;
        if (seen.has(token)) {
          duplicatesRemoved += 1;
        } else {
          seen.add(token);
          validImeis.push(token);
        }
      } else if (/^\d{6,20}$/.test(token)) {
        rowHadDigitAttempt = true;
      }
    }
    if (!rowHadValid && rowHadDigitAttempt) {
      invalidCount += 1;
    }
  }

  return { validImeis, duplicatesRemoved, invalidCount };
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

function getStateCodeByName(stateName, fallback = '24') {
  if (!stateName) return fallback;
  const matched = INDIAN_STATES.find(
    (s) => s.name.toLowerCase() === String(stateName).trim().toLowerCase()
  );
  return matched?.code || fallback;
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

function normalizePurchase(po) {
  return {
    ...po,
    id: String(po._id),
    supplierId: String(po.supplierId?._id || po.supplierId || ''),
    supplierName: po.supplierName || po.supplierId?.name || '-',
    supplierState: po.supplierState || po.supplierId?.state || '',
    date: po.purchaseDate ? String(po.purchaseDate).slice(0, 10) : '',
    grandTotal: Number(po.grandTotal || 0),
    returnedAmount: Number(po.returnedAmount || 0),
    paidAmount: Number(po.paidAmount || 0),
    refundedAmount: Number(po.refundedAmount || 0),
    balanceAmount: Number(po.balanceAmount || 0),
    refundableAmount: Number(po.refundableAmount || 0),
    paymentStatus: po.paymentStatus || 'unpaid',
  };
}

function normalizePurchaseReturn(pr) {
  return {
    ...pr,
    id: String(pr._id),
    purchaseId: String(pr.purchaseId?._id || pr.purchaseId || ''),
    purchaseNumber: pr.purchaseNumber || pr.purchaseId?.purchaseNumber || '-',
    supplierId: String(pr.supplierId || pr.purchaseId?.supplierId?._id || pr.purchaseId?.supplierId || ''),
    supplierName: pr.supplierName || pr.purchaseId?.supplierId?.name || '-',
    date: pr.returnDate ? String(pr.returnDate).slice(0, 10) : '',
    grandTotal: Number(pr.grandTotal || 0),
    refundedAmount: Number(pr.refundedAmount || 0),
    refundableAmount: Number(pr.refundableAmount || 0),
  };
}

function normalizeSupplier(s) {
  return {
    ...s,
    id: String(s._id),
    state: s.state || '',
  };
}

function normalizeProduct(p) {
  return {
    ...p,
    id: String(p._id),
    hsn: p.hsn || '8517',
    variant: p.variant || '',
    purchasePrice: Number(p.purchasePrice ?? 0),
    gstRate: Number(p.gstRate ?? 18),
    trackImei: Boolean(p.trackImei),
    isActive: p.isActive !== false,
  };
}

export function PurchasesPage() {
  const { state: erpState, currentUser, moduleSubIntent, clearIntent, can, hasPermission, requestConfirm, notify } = useERP();

  const canReadPurchases = hasPermission('purchase', 'read');
  const canCreatePurchase = hasPermission('purchase', 'create');
  const canEditPurchase = hasPermission('purchase', 'update');
  const canReadReturns = hasPermission('purchase_return', 'read');
  const canCreateReturn = hasPermission('purchase_return', 'create');
  const canReadSuppliers = hasPermission('supplier', 'read');
  const canReadProducts = hasPermission('product', 'read');
  const canCreatePayment = hasPermission('payment', 'create');
  const canReadPayments = hasPermission('payment', 'read');

  const [tab, setTab] = useState('bills');
  const [purchases, setPurchases] = useState([]);
  const [purchaseReturns, setPurchaseReturns] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailPo, setDetailPo] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [returnPo, setReturnPo] = useState(null);
  const [returnError, setReturnError] = useState('');
  const [returnSaving, setReturnSaving] = useState(false);
  const [returnForm, setReturnForm] = useState({
    returnNumber: '',
    date: todayISO(),
    reason: '',
    selectedImeis: {},
    qtyMap: {},
  });

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payError, setPayError] = useState('');
  const [paySaving, setPaySaving] = useState(false);
  const [payForm, setPayForm] = useState({
    paymentNumber: '',
    supplierId: '',
    purchaseId: '',
    date: todayISO(),
    amount: '',
    paymentMode: 'bank_transfer',
    reference: '',
    notes: '',
  });

  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundError, setRefundError] = useState('');
  const [refundSaving, setRefundSaving] = useState(false);
  const [refundForm, setRefundForm] = useState({
    paymentNumber: '',
    supplierId: '',
    purchaseReturnId: '',
    date: todayISO(),
    amount: '',
    paymentMode: 'bank_transfer',
    reference: '',
    notes: '',
  });

  const [form, setForm] = useState({
    id: null,
    purchaseNumber: '',
    supplierId: '',
    supplierInvoiceNo: '',
    date: todayISO(),
    notes: '',
    initialPaid: 0,
    paymentMode: 'bank_transfer',
    items: [],
  });

  const storeStateName = erpState?.tenant?.state || 'Gujarat';
  const storeStateCode = useMemo(() => getStateCodeByName(storeStateName, '24'), [storeStateName]);

  const loadPurchaseData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [poRes, retRes, supRes, prodRes] = await Promise.allSettled([
        canReadPurchases ? fetchAllPages(api.purchases) : Promise.resolve([]),
        canReadReturns ? fetchAllPages(api.purchaseReturns) : Promise.resolve([]),
        canReadSuppliers ? fetchAllPages(api.suppliers) : Promise.resolve([]),
        canReadProducts ? fetchAllPages(api.products) : Promise.resolve([]),
      ]);

      const primaryErrors = [];
      if (canReadPurchases && poRes.status === 'rejected' && poRes.reason?.status !== 403) {
        primaryErrors.push(extractApiError(poRes.reason, 'Failed to load purchase bills.'));
      }
      if (canReadReturns && retRes.status === 'rejected' && retRes.reason?.status !== 403) {
        primaryErrors.push(extractApiError(retRes.reason, 'Failed to load purchase returns.'));
      }
      if (primaryErrors.length > 0) {
        setLoadError(primaryErrors[0]);
      }

      const poRows = poRes.status === 'fulfilled' ? poRes.value || [] : [];
      const retRows = retRes.status === 'fulfilled' ? retRes.value || [] : [];
      const supRows = supRes.status === 'fulfilled' ? supRes.value || [] : [];
      const prodRows = prodRes.status === 'fulfilled' ? prodRes.value || [] : [];

      setPurchases(poRows.map(normalizePurchase));
      setPurchaseReturns(retRows.map(normalizePurchaseReturn));
      setSuppliers(supRows.map(normalizeSupplier));
      setProducts(prodRows.map(normalizeProduct));
    } catch (err) {
      if (err?.status !== 403) {
        setLoadError(extractApiError(err, 'Failed to load purchases from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [canReadPurchases, canReadReturns, canReadSuppliers, canReadProducts]);

  useEffect(() => {
    loadPurchaseData();
  }, [loadPurchaseData]);

  const openNewPurchase = useCallback(
    (supplierList = suppliers, poList = purchases) => {
      setFormError('');
      setForm({
        id: null,
        purchaseNumber: nextDocNumber('PO/26-27/', poList, 'purchaseNumber'),
        supplierId: supplierList[0]?.id || '',
        supplierInvoiceNo: '',
        date: todayISO(),
        notes: '',
        initialPaid: 0,
        paymentMode: 'bank_transfer',
        items: [],
      });
      setFormOpen(true);
    },
    [suppliers, purchases]
  );

  useEffect(() => {
    if (moduleSubIntent === 'new_purchase' && !loading) {
      if (canCreatePurchase) {
        openNewPurchase(suppliers, purchases);
      }
      clearIntent();
    }
  }, [moduleSubIntent, loading, suppliers, purchases, canCreatePurchase, openNewPurchase, clearIntent]);

  const summary = useMemo(() => {
    const confirmed = purchases.filter((p) =>
      ['received', 'partially_returned', 'returned'].includes(p.status)
    );
    const total = round2(
      confirmed.reduce((acc, p) => acc + Math.max(0, round2(p.grandTotal - p.returnedAmount)), 0)
    );
    const paid = round2(confirmed.reduce((acc, p) => acc + p.paidAmount, 0));
    const due = round2(confirmed.reduce((acc, p) => acc + p.balanceAmount, 0));
    const refundableTotal = round2(confirmed.reduce((acc, p) => acc + p.refundableAmount, 0));
    const drafts = purchases.filter((p) => p.status === 'draft').length;
    const unpaidBills = confirmed.filter((p) => p.balanceAmount > 0).length;
    const refundableReturns = purchaseReturns.filter((r) => r.refundableAmount > 0).length;
    return { count: confirmed.length, total, paid, due, refundableTotal, drafts, unpaidBills, refundableReturns };
  }, [purchases, purchaseReturns]);

  const openViewDetail = async (row) => {
    setDetailLoading(true);
    setDetailPo({
      ...row,
      items: [],
    });
    try {
      const res = await api.purchases.getById(row.id);
      if (res?.data) {
        setDetailPo(normalizePurchase(res.data));
      }
    } catch (err) {
      notify(extractApiError(err, 'Failed to load purchase details.'), 'error');
      setDetailPo(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const openEditDraft = async (row) => {
    setFormError('');
    try {
      const res = await api.purchases.getById(row.id);
      const po = res?.data;
      if (!po) return;
      setForm({
        id: String(po._id),
        purchaseNumber: po.purchaseNumber,
        supplierId: String(po.supplierId?._id || po.supplierId || ''),
        supplierInvoiceNo: po.supplierInvoiceNumber || '',
        date: po.purchaseDate ? String(po.purchaseDate).slice(0, 10) : todayISO(),
        notes: '',
        initialPaid: 0,
        paymentMode: 'bank_transfer',
        items: (po.items || []).map((it) => {
          const trackImei = Boolean(it.productId?.trackImei);
          const qty = Number(it.quantity) || 1;
          return {
            productId: String(it.productId?._id || it.productId || ''),
            productName: it.productId?.name || 'Product',
            variant: it.productId?.variant || '',
            hsn: it.productId?.hsn || '8517',
            qty,
            unitPrice: Number(it.unitPrice) || 0,
            discount: Number(it.discount) || 0,
            gstRate: Number(it.gstRate ?? 18),
            trackImei,
            imeis: trackImei ? Array.from({ length: qty }, () => '') : [],
          };
        }),
      });
      setFormOpen(true);
    } catch (err) {
      notify(extractApiError(err, 'Failed to load draft purchase.'), 'error');
    }
  };

  const addItemLine = (productId) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: prod.id,
          productName: prod.name,
          variant: prod.variant || '',
          hsn: prod.hsn || '8517',
          qty: 1,
          unitPrice: prod.purchasePrice || 0,
          discount: 0,
          gstRate: prod.gstRate ?? 18,
          trackImei: Boolean(prod.trackImei),
          imeis: prod.trackImei ? [''] : [],
        },
      ],
    }));
  };

  const updateLine = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        if (next.trackImei && patch.qty !== undefined) {
          const targetLen = Math.max(1, Number(patch.qty) || 1);
          const cur = [...(next.imeis || [])];
          while (cur.length < targetLen) cur.push('');
          next.imeis = cur.slice(0, targetLen);
        }
        return next;
      }),
    }));
  };

  const fillDemoImeis = (idx) => {
    const line = form.items[idx];
    const baseSeed = Math.floor(100000 + Math.random() * 800000);
    const imeis = Array.from({ length: Number(line.qty) || 1 }, (_, k) =>
      generateValidIMEI('35912804', baseSeed + k)
    );
    updateLine(idx, { imeis });
  };

  const handleImportImeisFile = async (idx, file) => {
    if (!file) return;
    const fileName = String(file.name || '').toLowerCase();
    if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
      notify('Save your Excel sheet as CSV (.csv) or text (.txt) first, then import it here.', 'error');
      return;
    }

    try {
      const text = await file.text();
      if (text.startsWith('PK\x03\x04')) {
        notify('Binary spreadsheets are not supported directly. Export as CSV (.csv) or TXT (.txt).', 'error');
        return;
      }

      const { validImeis, duplicatesRemoved, invalidCount } = parseImeiImportText(text);
      if (validImeis.length === 0) {
        notify('No valid 15-digit numeric IMEIs found in the selected file.', 'error');
        return;
      }

      const otherLineImeis = new Set();
      form.items.forEach((it, i) => {
        if (i !== idx && it.trackImei) {
          for (const v of it.imeis || []) {
            const trimmed = String(v || '').trim();
            if (trimmed) otherLineImeis.add(trimmed);
          }
        }
      });

      const filteredImeis = validImeis.filter((imei) => !otherLineImeis.has(imei));
      const crossLineDupes = validImeis.length - filteredImeis.length;
      if (filteredImeis.length === 0) {
        notify('All IMEIs in this file already exist on another line of this purchase bill.', 'error');
        return;
      }

      const currentQty = Math.max(1, Number(form.items[idx]?.qty) || 1);
      const nextQty = filteredImeis.length > currentQty ? filteredImeis.length : currentQty;
      const paddedImeis = [...filteredImeis];
      while (paddedImeis.length < nextQty) paddedImeis.push('');

      setFormError('');
      updateLine(idx, { qty: nextQty, imeis: paddedImeis });

      const notes = [];
      if (filteredImeis.length > currentQty) {
        notes.push(`qty updated to ${nextQty}`);
      } else if (filteredImeis.length < nextQty) {
        notes.push(`${nextQty - filteredImeis.length} slot(s) still blank`);
      }
      if (duplicatesRemoved + crossLineDupes > 0) {
        notes.push(`${duplicatesRemoved + crossLineDupes} duplicate(s) skipped`);
      }
      if (invalidCount > 0) {
        notes.push(`${invalidCount} invalid row(s) ignored`);
      }
      notify(
        `Imported ${filteredImeis.length} IMEI(s)${notes.length > 0 ? ` (${notes.join(', ')})` : ''}.`,
        invalidCount > 0 || filteredImeis.length < nextQty ? 'info' : 'success'
      );
    } catch {
      notify('Failed to read the selected IMEI file.', 'error');
    }
  };

  const handleExportImeisCsv = (idx) => {
    const line = form.items[idx];
    if (!line) return;
    const qtyTarget = Math.max(1, Number(line.qty) || 1);
    const entered = (line.imeis || [])
      .slice(0, qtyTarget)
      .map((v) => String(v || '').trim())
      .filter(Boolean);

    let exportImeis = entered;
    let exportedSample = false;
    if (exportImeis.length === 0) {
      const baseSeed = Math.floor(100000 + Math.random() * 800000);
      exportImeis = Array.from({ length: qtyTarget }, (_, k) =>
        generateValidIMEI('35912804', baseSeed + k)
      );
      exportedSample = true;
    }

    const csvContent = ['IMEI', ...exportImeis].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const slug =
      String(line.productName || 'product')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'product';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-imeis-${exportImeis.length}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    notify(
      exportedSample
        ? `Exported ${exportImeis.length} sample IMEI(s) to CSV for testing.`
        : `Exported ${exportImeis.length} entered IMEI(s) to CSV.`,
      'success'
    );
  };

  const selectedSupplier = suppliers.find((s) => s.id === form.supplierId);
  const selectedSupplierStateCode = useMemo(
    () => getStateCodeByName(selectedSupplier?.state || storeStateName, storeStateCode),
    [selectedSupplier?.state, storeStateName, storeStateCode]
  );

  const liveTotals = useMemo(
    () =>
      calculateDocumentTotals(
        form.items,
        storeStateCode,
        selectedSupplierStateCode,
        0
      ),
    [form.items, storeStateCode, selectedSupplierStateCode]
  );

  const handleSave = async (status) => {
    setFormError('');
    if (!form.supplierId) {
      setFormError('Please select a supplier.');
      return;
    }
    if (!String(form.purchaseNumber || '').trim()) {
      setFormError('Purchase number is required.');
      return;
    }
    if (!form.items.length) {
      setFormError('Add at least one product line.');
      return;
    }

    if (status === 'received') {
      const seenImeis = new Set();
      for (const it of form.items) {
        if (it.trackImei) {
          const qty = Math.max(1, parseInt(it.qty, 10) || 1);
          const imeis = (it.imeis || []).slice(0, qty).map((x) => String(x || '').trim());
          if (imeis.length !== qty || imeis.some((val) => !isValidIMEI(val))) {
            setFormError(`Enter ${qty} valid 15-digit numeric IMEI number(s) for "${it.productName}".`);
            return;
          }
          for (const val of imeis) {
            if (seenImeis.has(val)) {
              setFormError(`Duplicate IMEI ${val} entered on this purchase bill.`);
              return;
            }
            seenImeis.add(val);
          }
        }
      }
    }

    const payload = {
      supplierId: form.supplierId,
      purchaseNumber: String(form.purchaseNumber).trim().toUpperCase(),
      supplierInvoiceNumber: String(form.supplierInvoiceNo || '').trim(),
      purchaseDate: form.date || todayISO(),
      status,
      items: form.items.map((it) => {
        const quantity = Math.max(1, parseInt(it.qty, 10) || 1);
        return {
          productId: it.productId,
          quantity,
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
          discount: Math.max(0, Number(it.discount) || 0),
          gstRate: Number(it.gstRate ?? 18),
          imeis:
            status === 'received' && it.trackImei
              ? (it.imeis || [])
                  .slice(0, quantity)
                  .map((imeiNumber) => ({ imeiNumber: String(imeiNumber).trim() }))
              : [],
        };
      }),
    };

    setSaving(true);
    try {
      const res = form.id
        ? await api.purchases.update(form.id, payload)
        : await api.purchases.create(payload);
      const savedPo = res?.data;

      const initialPaid = canCreatePayment ? Number(form.initialPaid) || 0 : 0;
      if (status === 'received' && initialPaid > 0 && savedPo?._id) {
        const allocAmount = round2(Math.min(initialPaid, Number(savedPo.grandTotal || 0)));
        if (allocAmount > 0) {
          try {
            await api.payments.create({
              paymentType: 'payment',
              partyType: 'Supplier',
              partyId: savedPo.supplierId,
              paymentNumber: `PAY-${Date.now().toString().slice(-6)}`,
              paymentDate: form.date || todayISO(),
              amount: round2(initialPaid),
              paymentMode: form.paymentMode || 'bank_transfer',
              reference: savedPo.purchaseNumber,
              notes: form.notes ? String(form.notes).trim() : `Initial payment against ${savedPo.purchaseNumber}`,
              status: 'completed',
              allocations: [
                {
                  invoiceType: 'Purchase',
                  invoiceId: savedPo._id,
                  allocatedAmount: allocAmount,
                },
              ],
            });
          } catch (payErr) {
            notify(
              `Purchase ${savedPo.purchaseNumber} saved, but initial payment failed: ${extractApiError(payErr)}`,
              'error'
            );
            setFormOpen(false);
            await loadPurchaseData();
            return;
          }
        }
      }

      notify(
        status === 'draft'
          ? `Draft purchase ${savedPo?.purchaseNumber || ''} saved.`
          : `Purchase ${savedPo?.purchaseNumber || ''} confirmed and stock updated.`,
        'success'
      );
      setFormOpen(false);
      await loadPurchaseData();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to save purchase bill.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCancelPurchase = (row) => {
    requestConfirm({
      title: `Cancel ${row.purchaseNumber}?`,
      message:
        row.status === 'received'
          ? 'This reverses accessory stock and marks unsold IMEIs from this bill as returned/removed from stock. Blocked if any handset is sold or payments are allocated.'
          : 'This cancels the draft purchase order.',
      confirmLabel: 'Cancel Purchase',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.purchases.cancel(row.id);
          notify(`Purchase ${row.purchaseNumber} cancelled.`, 'success');
          await loadPurchaseData();
        } catch (err) {
          notify(extractApiError(err, 'Failed to cancel purchase.'), 'error');
        }
      },
    });
  };

  const openReturnModal = async (row) => {
    setReturnError('');
    try {
      const res = await api.purchases.getById(row.id);
      const po = res?.data;
      if (!po) return;
      setReturnPo(po);
      setReturnForm({
        returnNumber: nextDocNumber('DN/26-27/', purchaseReturns, 'returnNumber'),
        date: todayISO(),
        reason: 'Defective / Excess units',
        selectedImeis: {},
        qtyMap: {},
      });
    } catch (err) {
      notify(extractApiError(err, 'Failed to load purchase items for return.'), 'error');
    }
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!returnPo) return;
    setReturnError('');

    if (!String(returnForm.returnNumber || '').trim()) {
      setReturnError('Debit Note / Return Number is required.');
      return;
    }
    if (!String(returnForm.reason || '').trim()) {
      setReturnError('Return reason is required.');
      return;
    }

    const items = [];
    for (const it of returnPo.items || []) {
      const purchaseItemId = String(it._id);
      const trackImei = Boolean(it.productId?.trackImei);
      if (trackImei) {
        const chosen = (returnForm.selectedImeis[purchaseItemId] || []).filter(Boolean);
        if (chosen.length > 0) {
          items.push({
            purchaseItemId,
            quantity: chosen.length,
            imeiIds: chosen,
          });
        }
      } else {
        const q = parseInt(returnForm.qtyMap[purchaseItemId], 10) || 0;
        if (q > 0) {
          items.push({
            purchaseItemId,
            quantity: q,
          });
        }
      }
    }

    if (items.length === 0) {
      setReturnError('Select at least one IMEI or quantity to return.');
      return;
    }

    setReturnSaving(true);
    try {
      await api.purchaseReturns.create({
        purchaseId: String(returnPo._id),
        returnNumber: String(returnForm.returnNumber).trim().toUpperCase(),
        returnDate: returnForm.date || todayISO(),
        reason: String(returnForm.reason).trim(),
        items,
      });
      notify('Purchase return (Debit Note) recorded.', 'success');
      setReturnPo(null);
      await loadPurchaseData();
    } catch (err) {
      setReturnError(extractApiError(err, 'Failed to record purchase return.'));
    } finally {
      setReturnSaving(false);
    }
  };

  const canPaySupplier = canCreatePayment;

  const openPayModal = useCallback(
    async (po = null) => {
      setPayError('');
      let generatedVoucher = `PAY-${Date.now().toString().slice(-6)}`;

      if (canReadPayments) {
        try {
          const existingPayments = await fetchAllPages(api.payments, { paymentType: 'payment' });
          const nextNum = nextDocNumber('PAY/26-27/', existingPayments, 'paymentNumber');
          const usedNumbers = new Set(existingPayments.map((p) => String(p.paymentNumber || '').toUpperCase()));
          if (!usedNumbers.has(nextNum.toUpperCase())) {
            generatedVoucher = nextNum;
          }
        } catch {
          // keep timestamp voucher fallback
        }
      }

      const fallbackPo =
        po ||
        purchases.find(
          (p) => ['received', 'partially_returned'].includes(p.status) && p.balanceAmount > 0
        ) ||
        null;

      const resolvedSupplierId =
        fallbackPo?.supplierId || suppliers[0]?.id || '';
      const initialAmount =
        fallbackPo && fallbackPo.balanceAmount > 0
          ? String(round2(fallbackPo.balanceAmount))
          : '';

      setPayForm({
        paymentNumber: generatedVoucher,
        supplierId: resolvedSupplierId,
        purchaseId: fallbackPo?.id || '',
        date: todayISO(),
        amount: initialAmount,
        paymentMode: 'bank_transfer',
        reference: fallbackPo?.purchaseNumber || '',
        notes: fallbackPo?.purchaseNumber ? `Payment against ${fallbackPo.purchaseNumber}` : '',
      });
      setPayModalOpen(true);
    },
    [currentUser, purchases, suppliers]
  );

  const openPayablePurchasesForSupplier = useMemo(() => {
    if (!payForm.supplierId) return [];
    return purchases.filter(
      (p) =>
        p.supplierId === payForm.supplierId &&
        ['received', 'partially_returned'].includes(p.status) &&
        p.balanceAmount > 0
    );
  }, [purchases, payForm.supplierId]);

  const selectedPayPo = useMemo(
    () => openPayablePurchasesForSupplier.find((p) => p.id === payForm.purchaseId) || null,
    [openPayablePurchasesForSupplier, payForm.purchaseId]
  );

  const handlePaySupplierSubmit = async (e) => {
    e.preventDefault();
    setPayError('');

    const voucher = String(payForm.paymentNumber || '').trim().toUpperCase();
    const amount = round2(Number(payForm.amount) || 0);

    if (!payForm.supplierId) {
      setPayError('Select a supplier.');
      return;
    }
    if (!voucher) {
      setPayError('Voucher / Payment number is required.');
      return;
    }
    if (amount <= 0) {
      setPayError('Enter a payment amount greater than zero.');
      return;
    }
    if (selectedPayPo && amount > round2(selectedPayPo.balanceAmount)) {
      setPayError(
        `Payment amount cannot exceed remaining purchase balance (${formatINR(selectedPayPo.balanceAmount)}).`
      );
      return;
    }

    const allocations = [];
    if (selectedPayPo) {
      const allocMax = Math.max(0, round2(selectedPayPo.grandTotal - selectedPayPo.paidAmount));
      const allocAmount = round2(Math.min(amount, selectedPayPo.balanceAmount, allocMax));
      if (allocAmount > 0) {
        allocations.push({
          invoiceType: 'Purchase',
          invoiceId: selectedPayPo.id,
          allocatedAmount: allocAmount,
        });
      }
    }

    setPaySaving(true);
    try {
      await api.payments.create({
        paymentType: 'payment',
        partyType: 'Supplier',
        partyId: payForm.supplierId,
        paymentNumber: voucher,
        paymentDate: payForm.date || todayISO(),
        amount,
        paymentMode: payForm.paymentMode || 'bank_transfer',
        reference: String(payForm.reference || '').trim(),
        notes: String(payForm.notes || '').trim(),
        status: 'completed',
        allocations,
      });
      notify(
        selectedPayPo
          ? `Recorded ${formatINR(amount)} payment for ${selectedPayPo.purchaseNumber}.`
          : `Recorded ${formatINR(amount)} supplier payment.`,
        'success'
      );
      setPayModalOpen(false);
      await loadPurchaseData();
    } catch (err) {
      setPayError(extractApiError(err, 'Failed to record supplier payment.'));
    } finally {
      setPaySaving(false);
    }
  };

  const openRefundModal = useCallback(
    async ({ debitNote = null, po = null } = {}) => {
      setRefundError('');
      let generatedVoucher = `REF-${Date.now().toString().slice(-6)}`;
      const canReadPayments =
        currentUser?.isPlatformSuperAdmin ||
        !currentUser?.backendAuthenticated ||
        Boolean(currentUser?.permissions?.includes('payment:read'));

      if (canReadPayments) {
        try {
          const existingReceipts = await fetchAllPages(api.payments, { paymentType: 'receipt' });
          const nextNum = nextDocNumber('REF/26-27/', existingReceipts, 'paymentNumber');
          const usedNumbers = new Set(existingReceipts.map((p) => String(p.paymentNumber || '').toUpperCase()));
          if (!usedNumbers.has(nextNum.toUpperCase())) {
            generatedVoucher = nextNum;
          }
        } catch {
          // keep timestamp voucher fallback
        }
      }

      const fallbackReturn =
        debitNote ||
        (po ? purchaseReturns.find((r) => r.purchaseId === po.id && r.refundableAmount > 0) : null) ||
        purchaseReturns.find((r) => r.refundableAmount > 0) ||
        null;

      const resolvedSupplierId =
        fallbackReturn?.supplierId || po?.supplierId || suppliers[0]?.id || '';
      const initialAmt =
        fallbackReturn && fallbackReturn.refundableAmount > 0
          ? String(round2(fallbackReturn.refundableAmount))
          : po && po.refundableAmount > 0
            ? String(round2(po.refundableAmount))
            : '';

      setRefundForm({
        paymentNumber: generatedVoucher,
        supplierId: resolvedSupplierId,
        purchaseReturnId: fallbackReturn?.id || '',
        date: todayISO(),
        amount: initialAmt,
        paymentMode: 'bank_transfer',
        reference: fallbackReturn?.returnNumber || po?.purchaseNumber || '',
        notes: fallbackReturn?.returnNumber
          ? `Supplier refund against ${fallbackReturn.returnNumber}`
          : '',
      });
      setRefundModalOpen(true);
    },
    [currentUser, purchaseReturns, suppliers]
  );

  const openRefundableReturnsForSupplier = useMemo(() => {
    if (!refundForm.supplierId) return [];
    return purchaseReturns.filter(
      (r) => r.supplierId === refundForm.supplierId && r.refundableAmount > 0
    );
  }, [purchaseReturns, refundForm.supplierId]);

  const selectedRefundReturn = useMemo(
    () => openRefundableReturnsForSupplier.find((r) => r.id === refundForm.purchaseReturnId) || null,
    [openRefundableReturnsForSupplier, refundForm.purchaseReturnId]
  );

  const handleRefundSupplierSubmit = async (e) => {
    e.preventDefault();
    setRefundError('');

    const voucher = String(refundForm.paymentNumber || '').trim().toUpperCase();
    const amount = round2(Number(refundForm.amount) || 0);

    if (!refundForm.supplierId) {
      setRefundError('Select a supplier.');
      return;
    }
    if (!voucher) {
      setRefundError('Voucher / Receipt number is required.');
      return;
    }
    if (amount <= 0) {
      setRefundError('Enter a refund amount greater than zero.');
      return;
    }
    if (selectedRefundReturn && amount > round2(selectedRefundReturn.refundableAmount)) {
      setRefundError(
        `Refund amount cannot exceed remaining Debit Note refundable balance (${formatINR(selectedRefundReturn.refundableAmount)}).`
      );
      return;
    }

    const allocations = [];
    if (selectedRefundReturn) {
      const allocAmount = round2(Math.min(amount, selectedRefundReturn.refundableAmount));
      if (allocAmount > 0) {
        allocations.push({
          invoiceType: 'PurchaseReturn',
          invoiceId: selectedRefundReturn.id,
          allocatedAmount: allocAmount,
        });
      }
    }

    setRefundSaving(true);
    try {
      await api.payments.create({
        paymentType: 'receipt',
        partyType: 'Supplier',
        partyId: refundForm.supplierId,
        paymentNumber: voucher,
        paymentDate: refundForm.date || todayISO(),
        amount,
        paymentMode: refundForm.paymentMode || 'bank_transfer',
        reference: String(refundForm.reference || '').trim(),
        notes: String(refundForm.notes || '').trim(),
        status: 'completed',
        allocations,
      });
      notify(
        selectedRefundReturn
          ? `Recorded ${formatINR(amount)} supplier refund for ${selectedRefundReturn.returnNumber}.`
          : `Recorded ${formatINR(amount)} supplier refund.`,
        'success'
      );
      setRefundModalOpen(false);
      await loadPurchaseData();
    } catch (err) {
      setRefundError(extractApiError(err, 'Failed to record supplier refund.'));
    } finally {
      setRefundSaving(false);
    }
  };

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canReadPurchases) {
      list.push({ key: 'bills', label: 'Purchase Bills', count: purchases.length });
    }
    if (canReadReturns) {
      list.push({ key: 'returns', label: 'Purchase Returns (Debit Notes)', count: purchaseReturns.length });
    }
    return list;
  }, [canReadPurchases, canReadReturns, purchases.length, purchaseReturns.length]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === tab)) {
      setTab(visibleTabs[0].key);
    }
  }, [visibleTabs, tab]);

  return (
    <div>
      <PageHeader
        title="Purchase Management"
        subtitle="Record supplier GST bills, register IMEI serial numbers into stock, and process purchase returns"
        tabs={visibleTabs}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={loadPurchaseData}
              disabled={loading}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canPaySupplier && summary.refundableTotal > 0 && (
              <button
                type="button"
                onClick={() => openRefundModal()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-[13px] font-semibold text-emerald-800 bg-emerald-50/70 border border-emerald-200 hover:bg-emerald-100/70 rounded-lg shadow-2xs cursor-pointer transition-all"
              >
                <ArrowDownLeft className="w-4 h-4 text-emerald-700" />
                <span>Receive Refund</span>
                {summary.refundableReturns > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold bg-emerald-600 text-white tabular-nums">
                    {summary.refundableReturns}
                  </span>
                )}
              </button>
            )}
            {canPaySupplier && suppliers.length > 0 && (
              <button
                type="button"
                onClick={() => openPayModal()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-[13px] font-semibold text-slate-800 bg-white border border-slate-300 hover:border-[#2563EB]/50 hover:text-[#1D4ED8] hover:bg-blue-50/40 rounded-lg shadow-2xs cursor-pointer transition-all"
              >
                <Wallet className="w-4 h-4 text-[#2563EB]" />
                <span>Pay Supplier</span>
                {summary.unpaidBills > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 tabular-nums">
                    {summary.unpaidBills}
                  </span>
                )}
              </button>
            )}
            {canCreatePurchase && (
              <button
                type="button"
                onClick={() => openNewPurchase()}
                className="min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-2xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Purchase</span>
              </button>
            )}
          </div>
        }
      />

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadPurchaseData}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 mb-5">
        {canReadPurchases && (
          <>
            <StatCard
              label="Confirmed Purchases"
              value={formatINR(summary.total)}
              subtext={`${summary.count} bills · ${summary.drafts} draft`}
              icon={ShoppingBag}
              tone="primary"
              loading={loading && purchases.length === 0}
            />
            <StatCard
              label="Supplier Paid"
              value={formatINR(summary.paid)}
              subtext="Linked payments settled"
              icon={CheckCircle2}
              tone="success"
              loading={loading && purchases.length === 0}
            />
            <StatCard
              label="Payable Balance"
              value={formatINR(summary.due)}
              subtext="Pending to distributors"
              icon={Wallet}
              tone={summary.due > 0 ? 'warning' : 'success'}
              loading={loading && purchases.length === 0}
            />
          </>
        )}
        {canReadReturns && (
          <StatCard
            label="Debit Notes"
            value={String(purchaseReturns.length)}
            subtext="Purchase returns recorded"
            icon={RotateCcw}
            tone="neutral"
            loading={loading && purchaseReturns.length === 0}
          />
        )}
      </div>

      {canReadPurchases && tab === 'bills' && (
        <DataTable
          data={purchases}
          loading={loading}
          searchPlaceholder="Search PO number, supplier, invoice ref..."
          searchKeys={['purchaseNumber', 'supplierName', 'supplierInvoiceNumber']}
          emptyTitle={loading ? 'Loading purchase bills...' : 'No purchase bills found'}
          emptyDescription={
            loading
              ? 'Fetching supplier purchase bills from MongoDB.'
              : 'Click "+ New Purchase" to record a supplier GST bill and register stock.'
          }
          filters={[
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'received', label: 'Confirmed' },
                { value: 'partially_returned', label: 'Partial Return' },
                { value: 'returned', label: 'Returned' },
                { value: 'draft', label: 'Draft' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
          ]}
          columns={[
            {
              key: 'purchaseNumber',
              label: 'Purchase No.',
              render: (r) => (
                <div>
                  <div className="font-mono text-[12.5px] font-medium text-[#1D4ED8] md:whitespace-nowrap">{r.purchaseNumber}</div>
                  {r.supplierInvoiceNumber && (
                    <div className="text-[11px] text-slate-500 font-mono md:whitespace-nowrap">Bill: {r.supplierInvoiceNumber}</div>
                  )}
                </div>
              ),
            },
            {
              key: 'supplierName',
              label: 'Supplier',
              render: (r) => {
                const isInterState =
                  r.supplierState &&
                  r.supplierState.trim().toLowerCase() !== storeStateName.trim().toLowerCase();
                return (
                  <div>
                    <div className="font-medium text-slate-900">{r.supplierName}</div>
                    <div className="text-[11px] text-slate-500">
                      {isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}
                    </div>
                  </div>
                );
              },
            },
            { key: 'date', label: 'Date', cellClassName: 'md:whitespace-nowrap', render: (r) => formatDate(r.purchaseDate) },
            {
              key: 'grandTotal',
              label: 'Total',
              align: 'right',
              render: (r) => <span className="font-medium text-slate-900">{formatINR(r.grandTotal)}</span>,
            },
            {
              key: 'balanceAmount',
              label: 'Balance',
              align: 'right',
              render: (r) =>
                r.balanceAmount > 0 ? (
                  <span className="text-amber-700 font-medium">{formatINR(r.balanceAmount)}</span>
                ) : r.refundableAmount > 0 ? (
                  <span className="text-emerald-700 font-medium">Refund {formatINR(r.refundableAmount)}</span>
                ) : (
                  '—'
                ),
            },
            {
              key: 'status',
              label: 'Status',
              render: (r) => {
                if (r.status === 'received') {
                  return <StatusText status={r.paymentStatus} />;
                }
                if (r.status === 'partially_returned') {
                  return <StatusText status="partial" label="Partial Return" />;
                }
                return <StatusText status={r.status} />;
              },
            },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  {['received', 'partially_returned'].includes(r.status) &&
                    r.balanceAmount > 0 &&
                    canPaySupplier && (
                      <button
                        type="button"
                        onClick={() => openPayModal(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-md cursor-pointer transition-colors"
                        title="Record payment to supplier"
                      >
                        <IndianRupee className="w-3 h-3" />
                        <span>Pay</span>
                      </button>
                    )}
                  {['received', 'partially_returned', 'returned'].includes(r.status) &&
                    r.refundableAmount > 0 &&
                    canPaySupplier && (
                      <button
                        type="button"
                        onClick={() => openRefundModal({ po: r })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-md cursor-pointer transition-colors"
                        title="Receive refund from supplier"
                      >
                        <ArrowDownLeft className="w-3 h-3" />
                        <span>Refund</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => openViewDetail(r)}
                    className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer transition-colors"
                    title="View details"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {r.status === 'draft' && canEditPurchase && (
                    <button
                      type="button"
                      onClick={() => openEditDraft(r)}
                      className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer transition-colors"
                      title="Edit draft"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {['received', 'partially_returned'].includes(r.status) && canCreateReturn && (
                    <button
                      type="button"
                      onClick={() => openReturnModal(r)}
                      className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer transition-colors"
                      title="Create purchase return"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {['draft', 'received'].includes(r.status) && canEditPurchase && (
                    <button
                      type="button"
                      onClick={() => handleCancelPurchase(r)}
                      className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                      title="Cancel purchase"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {canReadReturns && tab === 'returns' && (
        <DataTable
          data={purchaseReturns}
          loading={loading}
          searchPlaceholder="Search debit note, PO, supplier..."
          searchKeys={['returnNumber', 'purchaseNumber', 'supplierName', 'reason']}
          emptyTitle={loading ? 'Loading debit notes...' : 'No purchase returns yet'}
          emptyDescription={
            loading
              ? 'Fetching debit notes from MongoDB.'
              : 'Use the return action on any confirmed purchase bill to issue a Debit Note.'
          }
          columns={[
            { key: 'returnNumber', label: 'Debit Note', cellClassName: 'font-mono text-[12.5px] font-medium text-slate-900' },
            { key: 'purchaseNumber', label: 'Against PO', cellClassName: 'font-mono text-[12.5px] text-[#1D4ED8]' },
            { key: 'supplierName', label: 'Supplier' },
            { key: 'date', label: 'Date', cellClassName: 'md:whitespace-nowrap', render: (r) => formatDate(r.returnDate) },
            { key: 'reason', label: 'Reason' },
            {
              key: 'grandTotal',
              label: 'Return Value',
              align: 'right',
              render: (r) => <span className="font-medium text-slate-900">{formatINR(r.grandTotal)}</span>,
            },
            {
              key: 'refundedAmount',
              label: 'Refunded',
              align: 'right',
              render: (r) =>
                r.refundedAmount > 0 ? (
                  <span className="font-medium text-emerald-700">{formatINR(r.refundedAmount)}</span>
                ) : (
                  '—'
                ),
            },
            {
              key: 'refundableAmount',
              label: 'Refund Status',
              align: 'right',
              render: (r) =>
                r.refundableAmount > 0 ? (
                  <span className="font-semibold text-[#1D4ED8]">Due {formatINR(r.refundableAmount)}</span>
                ) : r.refundedAmount > 0 ? (
                  <span className="text-[12px] font-medium text-emerald-700">Refund Settled</span>
                ) : (
                  <span className="text-[12px] text-slate-500">Adjusted in Bill</span>
                ),
            },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) =>
                r.refundableAmount > 0 && canPaySupplier ? (
                  <button
                    type="button"
                    onClick={() => openRefundModal({ debitNote: r })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-md cursor-pointer transition-colors"
                    title="Receive supplier refund for this Debit Note"
                  >
                    <ArrowDownLeft className="w-3 h-3" />
                    <span>Receive Refund</span>
                  </button>
                ) : (
                  <span className="text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      {/* New / Edit Purchase Modal */}
      <Modal
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false);
        }}
        title={form.id ? `Edit Draft Purchase · ${form.purchaseNumber || ''}` : 'New Purchase Bill'}
        subtitle="Draft bills do not change stock. Confirming adds IMEIs and accessory quantities immediately."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              disabled={saving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 transition-colors"
            >
              Cancel
            </button>
            {(form.id ? canEditPurchase : canCreatePurchase) && (
              <button
                type="button"
                disabled={!form.items.length || saving}
                onClick={() => handleSave('draft')}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer transition-colors"
              >
                Save as Draft
              </button>
            )}
            {(form.id ? canEditPurchase : canCreatePurchase) && (
              <button
                type="button"
                disabled={!form.items.length || saving}
                onClick={() => handleSave('received')}
                className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs disabled:opacity-50 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Saving...' : 'Confirm & Add Stock'}
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Purchase No. *</label>
              <input
                type="text"
                value={form.purchaseNumber}
                onChange={(e) => setForm({ ...form, purchaseNumber: e.target.value.toUpperCase() })}
                placeholder="PO/26-27/001"
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Supplier *</label>
              <Select
                value={form.supplierId}
                onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => {
                  const isInter =
                    s.state && s.state.trim().toLowerCase() !== storeStateName.trim().toLowerCase();
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name} ({isInter ? 'IGST' : 'Intra-State'})
                    </option>
                  );
                })}
              </Select>
              {suppliers.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">Create a supplier first in Master Data.</p>
              )}
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Supplier Bill / Ref No.</label>
              <input
                type="text"
                value={form.supplierInvoiceNo}
                onChange={(e) => setForm({ ...form, supplierInvoiceNo: e.target.value })}
                placeholder="e.g. MTD/26/1209"
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Purchase Date</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Add Product Picker */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-200">
            <Select
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  addItemLine(e.target.value);
                }
              }}
              className="w-full h-10 px-3 text-[13px] border border-slate-300 rounded-lg bg-slate-50"
            >
              <option value="">+ Select product to add to purchase bill...</option>
              {products
                .filter((p) => p.isActive)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.variant ? `(${p.variant})` : ''} — {p.trackImei ? 'IMEI Tracked' : 'Qty'} · Cost {formatINR(p.purchasePrice)}
                  </option>
                ))}
            </Select>
          </div>

          {/* Line Items */}
          {form.items.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-lg py-6 text-center text-[13px] text-slate-500">
              Add one or more phones or accessories above to build this purchase bill.
            </div>
          ) : (
            <div className="space-y-3">
              {form.items.map((item, idx) => (
                <div key={`${item.productId}_${idx}`} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/40 space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="col-span-2 sm:col-span-4">
                      <div className="text-[13.5px] font-semibold text-slate-900">{item.productName}</div>
                      <div className="text-[12px] text-slate-500">
                        {item.variant || 'Standard'} · HSN {item.hsn} · {item.trackImei ? 'IMEI Serial' : 'Qty Stock'}
                      </div>
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="block text-[11.5px] font-medium text-slate-500 mb-1">Qty</label>
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={(e) => updateLine(idx, { qty: Number(e.target.value) })}
                        className="w-full h-9.5 px-2.5 text-[13.5px] border border-slate-300 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="block text-[11.5px] font-medium text-slate-500 mb-1">Cost Price (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })}
                        className="w-full h-9.5 px-2.5 text-[13.5px] border border-slate-300 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="block text-[11.5px] font-medium text-slate-500 mb-1">GST %</label>
                      <Select
                        value={item.gstRate}
                        onChange={(e) => updateLine(idx, { gstRate: Number(e.target.value) })}
                        className="w-full h-9.5 px-2.5 text-[13.5px] border border-slate-300 rounded-lg bg-white"
                      >
                        {[0, 5, 12, 18, 28].map((r) => (
                          <option key={r} value={r}>{r}%</option>
                        ))}
                      </Select>
                    </div>
                    <div className="col-span-1 sm:col-span-2 flex items-center justify-end gap-2 h-9.5">
                      <span className="text-[13.5px] font-semibold text-slate-900 tabular-nums">
                        {formatINR(liveTotals.items[idx]?.total || 0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {item.trackImei && (
                    <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                      {(() => {
                        const qtyTarget = Math.max(1, Number(item.qty) || 1);
                        const filledValidCount = (item.imeis || [])
                          .slice(0, qtyTarget)
                          .filter((v) => isValidIMEI(v)).length;
                        const hasAnyInput = (item.imeis || []).some((v) => String(v || '').trim() !== '');
                        return (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11.5px] font-medium text-slate-600">
                                15-digit IMEIs (required to confirm):
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                                  filledValidCount === qtyTarget
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {filledValidCount} / {qtyTarget} valid
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 border border-blue-200/80 cursor-pointer transition-colors">
                                <Upload className="w-3.5 h-3.5" />
                                <span>Import CSV / TXT</span>
                                <input
                                  type="file"
                                  accept=".csv,.txt,text/csv,text/plain"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    await handleImportImeisFile(idx, file);
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => handleExportImeisCsv(idx)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 cursor-pointer transition-colors"
                                title="Export entered IMEIs or download sample CSV for current Qty"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Export CSV</span>
                              </button>
                              {hasAnyInput && (
                                <button
                                  type="button"
                                  onClick={() => updateLine(idx, { imeis: Array(qtyTarget).fill('') })}
                                  className="px-2 py-1 rounded-md text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                  Clear
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => fillDemoImeis(idx)}
                                className="text-[11.5px] font-medium text-slate-600 hover:text-[#1D4ED8] hover:underline cursor-pointer"
                              >
                                Demo IMEIs
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 ${
                          (item.imeis || []).length > 9 ? 'max-h-[220px] overflow-y-auto erp-scrollbar pr-0.5' : ''
                        }`}
                      >
                        {(item.imeis || []).map((imeiVal, k) => (
                          <input
                            key={k}
                            type="text"
                            maxLength={15}
                            value={imeiVal}
                            onChange={(e) => {
                              const nextImeis = [...item.imeis];
                              nextImeis[k] = e.target.value.replace(/\D/g, '');
                              updateLine(idx, { imeis: nextImeis });
                            }}
                            placeholder={`IMEI #${k + 1} (15 digits)`}
                            className="h-8 px-2.5 text-[12px] font-mono border border-slate-300 rounded bg-white focus:outline-none focus:border-[#1D4ED8]"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Totals & Optional Initial Payment */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-slate-200">
            <div className="md:col-span-7 space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
                  placeholder="Optional remarks..."
                />
              </div>
              {canCreatePayment && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-slate-700 mb-1">Paid Immediately (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.initialPaid}
                      onChange={(e) => setForm({ ...form, initialPaid: e.target.value })}
                      className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-slate-700 mb-1">Payment Mode</label>
                    <Select
                      value={form.paymentMode}
                      onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}
                      className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </Select>
                  </div>
                </div>
              )}
            </div>

            <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-[13px] space-y-1.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">Taxable Value</span>
                <span>{formatINR(liveTotals.taxableTotal, true)}</span>
              </div>
              {liveTotals.isInterState ? (
                <div className="flex justify-between">
                  <span className="text-slate-500">IGST</span>
                  <span>{formatINR(liveTotals.igstTotal, true)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">CGST</span>
                    <span>{formatINR(liveTotals.cgstTotal, true)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">SGST</span>
                    <span>{formatINR(liveTotals.sgstTotal, true)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 text-[15px] font-semibold text-slate-900">
                <span>Grand Total</span>
                <span>{formatINR(liveTotals.grandTotal, true)}</span>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* Purchase Detail Modal */}
      <Modal
        open={Boolean(detailPo)}
        onClose={() => setDetailPo(null)}
        title={`Purchase Bill · ${detailPo?.purchaseNumber || ''}`}
        subtitle={detailPo ? `${detailPo.supplierName} · ${formatDate(detailPo.purchaseDate)}` : ''}
        size="lg"
        footer={
          detailPo &&
          ['received', 'partially_returned', 'returned'].includes(detailPo.status) &&
          (detailPo.balanceAmount > 0 || detailPo.refundableAmount > 0) &&
          canPaySupplier ? (
            <>
              <button
                type="button"
                onClick={() => setDetailPo(null)}
                className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer"
              >
                Close
              </button>
              {detailPo.balanceAmount > 0 && canPaySupplier && (
                <button
                  type="button"
                  onClick={() => {
                    const targetPo = detailPo;
                    setDetailPo(null);
                    openPayModal(targetPo);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-2xs cursor-pointer transition-colors"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  Pay Supplier ({formatINR(detailPo.balanceAmount)})
                </button>
              )}
              {detailPo.refundableAmount > 0 && canPaySupplier && (
                <button
                  type="button"
                  onClick={() => {
                    const targetPo = detailPo;
                    setDetailPo(null);
                    openRefundModal({ po: targetPo });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs cursor-pointer transition-colors"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  Receive Refund ({formatINR(detailPo.refundableAmount)})
                </button>
              )}
            </>
          ) : null
        }
      >
        {detailPo && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <div className="text-slate-500">Status</div>
                <StatusText
                  status={
                    detailPo.status === 'received'
                      ? detailPo.paymentStatus
                      : detailPo.status === 'partially_returned'
                        ? 'partial'
                        : detailPo.status
                  }
                  label={detailPo.status === 'partially_returned' ? 'Partial Return' : undefined}
                />
              </div>
              <div>
                <div className="text-slate-500">Supplier Bill</div>
                <div className="font-mono text-slate-900">{detailPo.supplierInvoiceNumber || '-'}</div>
              </div>
              <div>
                <div className="text-slate-500">Paid</div>
                <div className="font-medium text-emerald-700 tabular-nums">{formatINR(detailPo.paidAmount)}</div>
              </div>
              <div>
                <div className="text-slate-500">
                  {detailPo.refundableAmount > 0 ? 'Refund Due' : 'Balance Due'}
                </div>
                <div
                  className={`font-medium tabular-nums ${
                    detailPo.refundableAmount > 0 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {detailPo.refundableAmount > 0
                    ? formatINR(detailPo.refundableAmount)
                    : formatINR(detailPo.balanceAmount)}
                </div>
              </div>
            </div>

            {detailLoading ? (
              <div className="py-8 text-center text-[13px] text-slate-500">Loading line items &amp; IMEIs...</div>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-[12.5px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-center">Qty</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                      <th className="px-3 py-2 text-right">GST</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(detailPo.items || []).map((it) => (
                      <tr key={it._id}>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{it.productId?.name || 'Product'}</div>
                          <div className="text-[11px] text-slate-500">{it.productId?.variant || 'Standard'}</div>
                          {it.imeis?.length > 0 && (
                            <div className="text-[10.5px] font-mono text-slate-600 mt-1">
                              IMEIs: {it.imeis.map((i) => `${i.imeiNumber} (${i.status})`).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums">{it.quantity}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.unitPrice)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{it.gstRate}%</td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">
                          {formatINR(it.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Purchase Return Modal */}
      <Modal
        open={Boolean(returnPo)}
        onClose={() => {
          if (!returnSaving) setReturnPo(null);
        }}
        title={`Purchase Return (Debit Note) · ${returnPo?.purchaseNumber || ''}`}
        subtitle="Only unsold IMEIs and currently available accessory stock can be returned."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReturnPo(null)}
              disabled={returnSaving}
              className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="po-return-form"
              disabled={returnSaving}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {returnSaving ? 'Recording...' : 'Record Return'}
            </button>
          </>
        }
      >
        {returnPo && (
          <form id="po-return-form" onSubmit={handleReturnSubmit} className="space-y-4">
            {returnError && (
              <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {returnError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Debit Note No. *</label>
                <input
                  type="text"
                  value={returnForm.returnNumber}
                  onChange={(e) => setReturnForm({ ...returnForm, returnNumber: e.target.value.toUpperCase() })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Return Date</label>
                <input
                  type="date"
                  value={returnForm.date}
                  onChange={(e) => setReturnForm({ ...returnForm, date: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Reason *</label>
                <input
                  type="text"
                  value={returnForm.reason}
                  onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-3">
              {(returnPo.items || []).map((it) => {
                const purchaseItemId = String(it._id);
                const trackImei = Boolean(it.productId?.trackImei);
                const avail = (it.imeis || []).filter((im) => im.status === 'in_stock');

                if (trackImei) {
                  return (
                    <div key={purchaseItemId} className="border border-slate-200 rounded-lg p-3">
                      <div className="text-[13px] font-medium text-slate-900">
                        {it.productId?.name || 'Product'} {it.productId?.variant ? `(${it.productId.variant})` : ''}
                      </div>
                      {avail.length === 0 ? (
                        <div className="text-[12px] text-slate-500 mt-1">All units sold or already returned.</div>
                      ) : (
                        <div className="mt-2 space-y-1">
                          {avail.map((im) => {
                            const imeiId = String(im._id);
                            const checked = (returnForm.selectedImeis[purchaseItemId] || []).includes(imeiId);
                            return (
                              <label key={imeiId} className="flex items-center gap-2 text-[12px] font-mono cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const cur = returnForm.selectedImeis[purchaseItemId] || [];
                                    const next = e.target.checked
                                      ? [...cur, imeiId]
                                      : cur.filter((x) => x !== imeiId);
                                    setReturnForm({
                                      ...returnForm,
                                      selectedImeis: { ...returnForm.selectedImeis, [purchaseItemId]: next },
                                    });
                                  }}
                                />
                                {im.imeiNumber}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={purchaseItemId} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium text-slate-900">
                        {it.productId?.name || 'Product'} {it.productId?.variant ? `(${it.productId.variant})` : ''}
                      </div>
                      <div className="text-[11.5px] text-slate-500">
                        Purchased: {it.quantity} · Returnable: {it.remainingQuantity ?? it.quantity}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.remainingQuantity ?? it.quantity}
                      disabled={(it.remainingQuantity ?? it.quantity) <= 0}
                      value={returnForm.qtyMap[purchaseItemId] || ''}
                      onChange={(e) =>
                        setReturnForm({
                          ...returnForm,
                          qtyMap: { ...returnForm.qtyMap, [purchaseItemId]: e.target.value },
                        })
                      }
                      placeholder="Qty"
                      className="w-20 h-8 px-2 text-[13px] border border-slate-300 rounded tabular-nums"
                    />
                  </div>
                );
              })}
            </div>
          </form>
        )}
      </Modal>

      {/* Pay Supplier Modal */}
      <Modal
        open={payModalOpen}
        onClose={() => {
          if (!paySaving) setPayModalOpen(false);
        }}
        title="Pay Supplier"
        subtitle="Record a supplier payment and allocate it against an open purchase bill."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              disabled={paySaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="purchase-pay-form"
              disabled={paySaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              <IndianRupee className="w-4 h-4" />
              {paySaving ? 'Saving...' : 'Record Payment'}
            </button>
          </>
        }
      >
        <form id="purchase-pay-form" onSubmit={handlePaySupplierSubmit} className="space-y-3.5">
          {payError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {payError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Payment Voucher No. *</label>
              <input
                type="text"
                required
                value={payForm.paymentNumber}
                onChange={(e) => setPayForm({ ...payForm, paymentNumber: e.target.value.toUpperCase() })}
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Payment Date *</label>
              <input
                type="date"
                required
                value={payForm.date}
                onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Supplier *</label>
              <Select
                value={payForm.supplierId}
                onChange={(e) => {
                  const nextSupplierId = e.target.value;
                  const firstOpenPo = purchases.find(
                    (p) =>
                      p.supplierId === nextSupplierId &&
                      ['received', 'partially_returned'].includes(p.status) &&
                      p.balanceAmount > 0
                  );
                  setPayForm((prev) => ({
                    ...prev,
                    supplierId: nextSupplierId,
                    purchaseId: firstOpenPo?.id || '',
                    amount: firstOpenPo ? String(round2(firstOpenPo.balanceAmount)) : '',
                    reference: firstOpenPo?.purchaseNumber || '',
                    notes: firstOpenPo ? `Payment against ${firstOpenPo.purchaseNumber}` : '',
                  }));
                }}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Against Purchase Bill</label>
              <Select
                value={payForm.purchaseId}
                onChange={(e) => {
                  const poId = e.target.value;
                  const matchedPo = openPayablePurchasesForSupplier.find((p) => p.id === poId);
                  setPayForm((prev) => ({
                    ...prev,
                    purchaseId: poId,
                    amount: matchedPo ? String(round2(matchedPo.balanceAmount)) : prev.amount,
                    reference: matchedPo ? matchedPo.purchaseNumber : '',
                    notes: matchedPo ? `Payment against ${matchedPo.purchaseNumber}` : '',
                  }));
                }}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">On Account (Unallocated)</option>
                {openPayablePurchasesForSupplier.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.purchaseNumber} — Due {formatINR(po.balanceAmount)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {selectedPayPo && (
            <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-[12px] tabular-nums">
              <div>
                <div className="text-slate-500">Bill Net Total</div>
                <div className="font-semibold text-slate-900">
                  {formatINR(Math.max(0, round2(selectedPayPo.grandTotal - selectedPayPo.returnedAmount)))}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Already Paid</div>
                <div className="font-semibold text-emerald-700">{formatINR(selectedPayPo.paidAmount)}</div>
              </div>
              <div>
                <div className="text-slate-500">Balance Due</div>
                <div className="font-semibold text-amber-700">{formatINR(selectedPayPo.balanceAmount)}</div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[12px] font-medium text-slate-700">Amount (₹) *</label>
                {selectedPayPo && selectedPayPo.balanceAmount > 0 && (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPayForm((prev) => ({ ...prev, amount: String(round2(selectedPayPo.balanceAmount / 2)) }))}
                      className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayForm((prev) => ({ ...prev, amount: String(round2(selectedPayPo.balanceAmount)) }))}
                      className="px-2 py-0.5 rounded text-[11px] font-medium bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] border border-blue-200/70 cursor-pointer transition-colors"
                    >
                      Full Due
                    </button>
                  </div>
                )}
              </div>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                max={selectedPayPo ? round2(selectedPayPo.balanceAmount) : undefined}
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                placeholder="0.00"
                className="w-full h-10 px-3 text-[14px] font-semibold border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1.5">Payment Mode *</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {PAYMENT_MODES.map((m) => {
                  const active = payForm.paymentMode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setPayForm({ ...payForm, paymentMode: m.value })}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Reference / UTR / Cheque No.</label>
              <input
                type="text"
                value={payForm.reference}
                onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                placeholder="UTR / Txn ID / PO ref"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                placeholder="Optional payment note"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Receive Supplier Refund Modal */}
      <Modal
        open={refundModalOpen}
        onClose={() => {
          if (!refundSaving) setRefundModalOpen(false);
        }}
        title="Receive Supplier Refund"
        subtitle="Record money received back from a supplier against an overpaid Purchase Return (Debit Note)."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRefundModalOpen(false)}
              disabled={refundSaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="purchase-refund-form"
              disabled={refundSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13.5px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              <ArrowDownLeft className="w-4 h-4" />
              {refundSaving ? 'Saving...' : 'Record Refund'}
            </button>
          </>
        }
      >
        <form id="purchase-refund-form" onSubmit={handleRefundSupplierSubmit} className="space-y-3.5">
          {refundError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {refundError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Refund Receipt No. *</label>
              <input
                type="text"
                required
                value={refundForm.paymentNumber}
                onChange={(e) => setRefundForm({ ...refundForm, paymentNumber: e.target.value.toUpperCase() })}
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Receipt Date *</label>
              <input
                type="date"
                required
                value={refundForm.date}
                onChange={(e) => setRefundForm({ ...refundForm, date: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Supplier *</label>
              <Select
                value={refundForm.supplierId}
                onChange={(e) => {
                  const nextSupplierId = e.target.value;
                  const firstRet = purchaseReturns.find(
                    (r) => r.supplierId === nextSupplierId && r.refundableAmount > 0
                  );
                  setRefundForm((prev) => ({
                    ...prev,
                    supplierId: nextSupplierId,
                    purchaseReturnId: firstRet?.id || '',
                    amount: firstRet ? String(round2(firstRet.refundableAmount)) : '',
                    reference: firstRet?.returnNumber || '',
                    notes: firstRet ? `Supplier refund against ${firstRet.returnNumber}` : '',
                  }));
                }}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Against Debit Note</label>
              <Select
                value={refundForm.purchaseReturnId}
                onChange={(e) => {
                  const retId = e.target.value;
                  const matchedRet = openRefundableReturnsForSupplier.find((r) => r.id === retId);
                  setRefundForm((prev) => ({
                    ...prev,
                    purchaseReturnId: retId,
                    amount: matchedRet ? String(round2(matchedRet.refundableAmount)) : prev.amount,
                    reference: matchedRet ? matchedRet.returnNumber : '',
                    notes: matchedRet ? `Supplier refund against ${matchedRet.returnNumber}` : '',
                  }));
                }}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">On Account (Unallocated)</option>
                {openRefundableReturnsForSupplier.map((ret) => (
                  <option key={ret.id} value={ret.id}>
                    {ret.returnNumber} ({ret.purchaseNumber}) — Due {formatINR(ret.refundableAmount)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {selectedRefundReturn && (
            <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-[12px] tabular-nums">
              <div>
                <div className="text-slate-500">Return Value</div>
                <div className="font-semibold text-slate-900">{formatINR(selectedRefundReturn.grandTotal)}</div>
              </div>
              <div>
                <div className="text-slate-500">Already Refunded</div>
                <div className="font-semibold text-slate-700">{formatINR(selectedRefundReturn.refundedAmount)}</div>
              </div>
              <div>
                <div className="text-slate-500">Refund Due</div>
                <div className="font-semibold text-emerald-700">{formatINR(selectedRefundReturn.refundableAmount)}</div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[12px] font-medium text-slate-700">Refund Amount (₹) *</label>
                {selectedRefundReturn && selectedRefundReturn.refundableAmount > 0 && (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setRefundForm((prev) => ({
                          ...prev,
                          amount: String(round2(selectedRefundReturn.refundableAmount / 2)),
                        }))
                      }
                      className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRefundForm((prev) => ({
                          ...prev,
                          amount: String(round2(selectedRefundReturn.refundableAmount)),
                        }))
                      }
                      className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70 cursor-pointer transition-colors"
                    >
                      Full Refund
                    </button>
                  </div>
                )}
              </div>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                max={selectedRefundReturn ? round2(selectedRefundReturn.refundableAmount) : undefined}
                value={refundForm.amount}
                onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
                placeholder="0.00"
                className="w-full h-10 px-3 text-[14px] font-semibold border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1.5">Receipt Mode *</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {PAYMENT_MODES.map((m) => {
                  const active = refundForm.paymentMode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setRefundForm({ ...refundForm, paymentMode: m.value })}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Reference / UTR / Cheque No.</label>
              <input
                type="text"
                value={refundForm.reference}
                onChange={(e) => setRefundForm({ ...refundForm, reference: e.target.value })}
                placeholder="UTR / Txn ID / Debit Note ref"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={refundForm.notes}
                onChange={(e) => setRefundForm({ ...refundForm, notes: e.target.value })}
                placeholder="Optional refund note"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
