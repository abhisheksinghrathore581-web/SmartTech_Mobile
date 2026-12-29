import { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Eye,
  Pencil,
  Download,
  RotateCcw,
  Ban,
  CheckCircle2,
  UserPlus,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import {
  getInvoicePaymentStatus,
  getInvoiceTotals,
  getProductLiveStock,
  getReturnTotals,
} from '../../services/erpCalculations';
import { formatDate, formatINR, INDIAN_STATES, todayISO } from '../../utils/format';
import { calculateDocumentTotals } from '../../utils/gst';
import { downloadInvoicePDF } from '../../utils/pdfInvoice';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { InvoicePreviewModal } from '../../components/invoice/InvoicePreview';

function emptyDraft(settings, defaultCustomer) {
  return {
    id: null,
    invoiceNumber: '',
    date: todayISO(),
    customerId: defaultCustomer?.id || 'cus_walkin',
    placeOfSupplyStateCode: defaultCustomer?.stateCode || settings.stateCode || '08',
    paymentMode: 'UPI',
    extraDiscount: 0,
    initialPaid: '',
    paymentRef: '',
    notes: '',
    items: [],
  };
}

export function SalesPage() {
  const {
    state,
    moduleSubIntent,
    clearIntent,
    can,
    saveSale,
    cancelSale,
    createSalesReturn,
    saveRecord,
    requestConfirm,
    notify,
  } = useERP();

  const [tab, setTab] = useState('invoices');
  const [posSearch, setPosSearch] = useState('');
  const [posCategory, setPosCategory] = useState('all');
  const [cart, setCart] = useState(() => emptyDraft(state.settings, state.customers[0]));
  const [previewData, setPreviewData] = useState(null);
  const [returnInv, setReturnInv] = useState(null);
  const [returnForm, setReturnForm] = useState({ date: todayISO(), reason: '', restock: true, selectedImeis: {}, qtyMap: {} });
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCust, setQuickCust] = useState({ name: '', phone: '', gstin: '', city: 'Jaipur', stateCode: '08' });

  const enrichedSales = useMemo(
    () =>
      state.sales.map((inv) => ({
        ...inv,
        payInfo: getInvoicePaymentStatus(inv, state.payments, state.salesReturns, state.settings),
      })),
    [state.sales, state.payments, state.salesReturns, state.settings]
  );

  useEffect(() => {
    if (!moduleSubIntent) return;
    if (moduleSubIntent === 'new_pos') {
      setCart(emptyDraft(state.settings, state.customers[0]));
      setTab('pos');
      clearIntent();
    } else if (moduleSubIntent.viewInvoiceId) {
      const target = state.sales.find((s) => s.id === moduleSubIntent.viewInvoiceId);
      if (target) openInvoicePreview(target);
      clearIntent();
    }
  }, [moduleSubIntent]);

  const availableImeisByProduct = useMemo(() => {
    const map = new Map();
    state.imeis.forEach((im) => {
      if (im.status === 'in_stock') {
        const arr = map.get(im.productId) || [];
        arr.push(im);
        map.set(im.productId, arr);
      }
    });
    return map;
  }, [state.imeis]);

  const posCatalog = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return state.products
      .filter((p) => p.active)
      .filter((p) => posCategory === 'all' || p.categoryId === posCategory)
      .map((p) => ({
        ...p,
        liveStock: getProductLiveStock(p, state.imeis),
        availImeis: availableImeisByProduct.get(p.id) || [],
      }))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.variant || '').toLowerCase().includes(q) ||
          p.availImeis.some((im) => im.imei.includes(q))
        );
      });
  }, [state.products, state.imeis, availableImeisByProduct, posSearch, posCategory]);

  const selectedCustomer = state.customers.find((c) => c.id === cart.customerId);
  const cartTotals = useMemo(
    () =>
      calculateDocumentTotals(
        cart.items,
        state.settings.stateCode,
        cart.placeOfSupplyStateCode || selectedCustomer?.stateCode || state.settings.stateCode,
        cart.extraDiscount
      ),
    [cart.items, cart.placeOfSupplyStateCode, cart.extraDiscount, selectedCustomer, state.settings.stateCode]
  );

  const addProductToCart = (prod) => {
    if (prod.liveStock <= 0) {
      notify(`${prod.name} is currently out of stock.`, 'error');
      return;
    }
    setCart((prev) => {
      const existingIdx = prev.items.findIndex((it) => it.productId === prod.id);
      if (existingIdx >= 0 && !prod.trackImei) {
        const curQty = prev.items[existingIdx].qty;
        if (curQty + 1 > prod.liveStock) {
          notify(`Only ${prod.liveStock} unit(s) available for ${prod.name}.`, 'error');
          return prev;
        }
        return {
          ...prev,
          items: prev.items.map((it, i) => (i === existingIdx ? { ...it, qty: curQty + 1 } : it)),
        };
      }
      if (existingIdx >= 0 && prod.trackImei) {
        const curItem = prev.items[existingIdx];
        const nextAvail = prod.availImeis.find((im) => !curItem.imeis.includes(im.imei));
        if (!nextAvail) {
          notify(`No more in-stock IMEIs available for ${prod.name}.`, 'error');
          return prev;
        }
        return {
          ...prev,
          items: prev.items.map((it, i) =>
            i === existingIdx ? { ...it, qty: it.qty + 1, imeis: [...it.imeis, nextAvail.imei] } : it
          ),
        };
      }

      const firstImei = prod.trackImei ? prod.availImeis[0]?.imei : null;
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            productId: prod.id,
            productName: prod.name,
            variant: prod.variant || '',
            hsnCode: prod.hsnCode || '8517',
            qty: 1,
            unitPrice: prod.sellingPrice || 0,
            discount: 0,
            discountType: 'flat',
            gstRate: prod.gstRate ?? 18,
            trackImei: Boolean(prod.trackImei),
            imeis: firstImei ? [firstImei] : [],
          },
        ],
      };
    });
  };

  const updateCartLine = (idx, patch) => {
    setCart((prev) => ({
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

  const openInvoicePreview = (inv) => {
    const customer = state.customers.find((c) => c.id === inv.customerId);
    const totals = getInvoiceTotals(inv, state.settings);
    const payInfo = getInvoicePaymentStatus(inv, state.payments, state.salesReturns, state.settings);
    setPreviewData({
      invoice: inv,
      customer,
      totals,
      paidAmount: payInfo.paid,
      balanceAmount: payInfo.balance,
      isUnsaved: false,
    });
  };

  const previewCurrentCart = () => {
    if (!cart.items.length) {
      notify('Add at least one item to preview the invoice.', 'error');
      return;
    }
    const fakeInv = {
      ...cart,
      invoiceNumber: cart.invoiceNumber || 'DRAFT-PREVIEW',
      customerName: selectedCustomer?.name || 'Walk-in Customer',
      customerPhone: selectedCustomer?.phone || '',
      status: 'draft',
    };
    const paid = cart.initialPaid === '' ? cartTotals.grandTotal : Math.max(0, Number(cart.initialPaid) || 0);
    setPreviewData({
      invoice: fakeInv,
      customer: selectedCustomer,
      totals: cartTotals,
      paidAmount: Math.min(paid, cartTotals.grandTotal),
      balanceAmount: Math.max(0, cartTotals.grandTotal - paid),
      isUnsaved: true,
    });
  };

  const submitCart = (targetStatus) => {
    const initialPaidVal =
      targetStatus === 'confirmed'
        ? cart.initialPaid === ''
          ? cartTotals.grandTotal
          : Number(cart.initialPaid) || 0
        : 0;

    const res = saveSale(
      {
        ...cart,
        initialPaid: initialPaidVal,
      },
      targetStatus
    );

    if (res.ok) {
      setCart(emptyDraft(state.settings, state.customers[0]));
      if (targetStatus === 'confirmed') {
        const customer = state.customers.find((c) => c.id === res.sale.customerId);
        const totals = getInvoiceTotals(res.sale, state.settings);
        const paidAmt = Math.min(initialPaidVal, totals.grandTotal);
        setPreviewData({
          invoice: res.sale,
          customer,
          totals,
          paidAmount: paidAmt,
          balanceAmount: Math.max(0, totals.grandTotal - paidAmt),
          isUnsaved: false,
        });
      } else {
        setTab('invoices');
      }
    }
  };

  const loadDraftIntoPOS = (inv) => {
    setCart({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      date: inv.date,
      customerId: inv.customerId,
      placeOfSupplyStateCode: inv.placeOfSupplyStateCode || state.settings.stateCode,
      paymentMode: inv.paymentMode || 'UPI',
      extraDiscount: inv.extraDiscount || 0,
      initialPaid: '',
      paymentRef: '',
      notes: inv.notes || '',
      items: inv.items.map((it) => ({ ...it, imeis: [...(it.imeis || [])] })),
    });
    setPreviewData(null);
    setTab('pos');
  };

  const handleQuickCustomer = (e) => {
    e.preventDefault();
    if (!quickCust.name.trim() || !/^\d{10}$/.test(quickCust.phone.trim())) {
      notify('Enter a valid customer name and 10-digit phone number.', 'error');
      return;
    }
    const newId = `cus_${Date.now().toString(36)}`;
    const st = INDIAN_STATES.find((s) => s.code === quickCust.stateCode);
    saveRecord(
      'customers',
      {
        id: newId,
        name: quickCust.name.trim(),
        phone: quickCust.phone.trim(),
        gstin: quickCust.gstin.trim().toUpperCase(),
        city: quickCust.city.trim(),
        state: st?.name || 'Rajasthan',
        stateCode: quickCust.stateCode,
        address: quickCust.city.trim(),
        type: quickCust.gstin.trim() ? 'B2B' : 'Retail',
        openingBalance: 0,
      },
      'Customer'
    );
    setCart((c) => ({ ...c, customerId: newId, placeOfSupplyStateCode: quickCust.stateCode }));
    setQuickCustOpen(false);
    setQuickCust({ name: '', phone: '', gstin: '', city: 'Jaipur', stateCode: '08' });
  };

  const openReturnModal = (inv) => {
    setReturnInv(inv);
    setReturnForm({ date: todayISO(), reason: 'Customer return / Credit Note', restock: true, selectedImeis: {}, qtyMap: {} });
  };

  const handleReturnSubmit = (e) => {
    e.preventDefault();
    if (!returnInv) return;
    const items = [];
    for (const it of returnInv.items) {
      if (it.trackImei) {
        const chosen = (returnForm.selectedImeis[it.productId] || []).filter(Boolean);
        if (chosen.length > 0) items.push({ ...it, qty: chosen.length, imeis: chosen });
      } else {
        const q = Number(returnForm.qtyMap[it.productId]) || 0;
        if (q > 0) items.push({ ...it, qty: q, imeis: [] });
      }
    }
    const res = createSalesReturn({
      invoiceId: returnInv.id,
      date: returnForm.date,
      reason: returnForm.reason,
      restock: returnForm.restock,
      items,
    });
    if (res.ok) setReturnInv(null);
  };

  return (
    <div>
      <PageHeader
        title="Sales & Billing"
        subtitle="POS counter billing, GST tax invoicing (CGST/SGST/IGST), A4 print/PDF, and credit notes"
        tabs={[
          { key: 'invoices', label: 'GST Invoices', count: state.sales.length },
          { key: 'pos', label: cart.id ? `Edit Draft (${cart.invoiceNumber})` : 'POS Billing / New Invoice' },
          { key: 'returns', label: 'Sales Returns (Credit Notes)', count: state.salesReturns.length },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          tab !== 'pos' &&
          can('sales', 'create') && (
            <button
              type="button"
              onClick={() => {
                setCart(emptyDraft(state.settings, state.customers[0]));
                setTab('pos');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New POS Invoice
            </button>
          )
        }
      />

      {/* INVOICES LIST */}
      {tab === 'invoices' && (
        <DataTable
          data={enrichedSales}
          searchPlaceholder="Search invoice number, customer, phone, IMEI..."
          searchKeys={[
            'invoiceNumber',
            'customerName',
            'customerPhone',
            (r) => r.items.flatMap((i) => i.imeis || []).join(' '),
          ]}
          filters={[
            {
              key: 'status',
              label: 'Doc Status',
              options: [
                { value: 'confirmed', label: 'Confirmed' },
                { value: 'draft', label: 'Draft' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
            {
              key: 'payLabel',
              label: 'Payment',
              getValue: (r) => r.payInfo.label,
              options: [
                { value: 'Paid', label: 'Paid' },
                { value: 'Partial', label: 'Partial' },
                { value: 'Unpaid', label: 'Unpaid' },
                { value: 'Draft', label: 'Draft' },
                { value: 'Returned', label: 'Returned' },
              ],
            },
          ]}
          onRowClick={(r) => openInvoicePreview(r)}
          columns={[
            {
              key: 'invoiceNumber',
              label: 'Invoice No.',
              render: (r) => (
                <div>
                  <div className="font-mono text-[12.5px] font-medium text-[#1D4ED8]">{r.invoiceNumber}</div>
                  <div className="text-[11px] text-slate-500">
                    {r.placeOfSupplyStateCode !== state.settings.stateCode ? 'IGST' : 'CGST + SGST'} · {r.paymentMode}
                  </div>
                </div>
              ),
            },
            {
              key: 'customerName',
              label: 'Customer',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.customerName}</div>
                  <div className="text-[11px] font-mono text-slate-500">{r.customerPhone || '-'}</div>
                </div>
              ),
            },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            {
              key: 'grandTotal',
              label: 'Total',
              align: 'right',
              sortValue: (r) => r.payInfo.grandTotal,
              render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.payInfo.grandTotal)}</span>,
            },
            {
              key: 'paid',
              label: 'Paid',
              align: 'right',
              sortValue: (r) => r.payInfo.paid,
              render: (r) => <span className="text-emerald-700">{r.payInfo.paid > 0 ? formatINR(r.payInfo.paid) : '—'}</span>,
            },
            {
              key: 'balance',
              label: 'Balance',
              align: 'right',
              sortValue: (r) => r.payInfo.balance,
              render: (r) =>
                r.payInfo.balance > 0 ? (
                  <span className="font-semibold text-red-700">{formatINR(r.payInfo.balance)}</span>
                ) : (
                  '—'
                ),
            },
            { key: 'status', label: 'Status', render: (r) => <StatusText status={r.payInfo.label} /> },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openInvoicePreview(r)}
                    className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                    title="Preview / Print A4"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadInvoicePDF({
                        invoice: r,
                        customer: state.customers.find((c) => c.id === r.customerId),
                        settings: state.settings,
                        totals: getInvoiceTotals(r, state.settings),
                        paidAmount: r.payInfo.paid,
                        balanceAmount: r.payInfo.balance,
                      })
                    }
                    className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                    title="Download PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {r.status === 'draft' && can('sales', 'edit') && (
                    <button
                      type="button"
                      onClick={() => loadDraftIntoPOS(r)}
                      className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                      title="Edit draft"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {r.status === 'confirmed' && can('sales', 'return') && (
                    <button
                      type="button"
                      onClick={() => openReturnModal(r)}
                      className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                      title="Sales Return / Credit Note"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {r.status !== 'cancelled' && can('sales', 'cancel') && (
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirm({
                          title: `Cancel ${r.invoiceNumber}?`,
                          message:
                            r.status === 'confirmed'
                              ? 'Cancelling this confirmed invoice will restore sold IMEIs back to In Stock and reverse accessory stock deductions.'
                              : 'This cancels the draft invoice.',
                          confirmLabel: 'Cancel Invoice',
                          variant: 'danger',
                          onConfirm: () => cancelSale(r.id),
                        })
                      }
                      className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Cancel invoice"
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

      {/* POS BILLING WORKSPACE */}
      {tab === 'pos' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Product Catalog */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  placeholder="Search model, SKU, or scan 15-digit IMEI..."
                  className="w-full h-9 pl-8.5 pr-3 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setPosCategory('all')}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    posCategory === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  All
                </button>
                {state.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setPosCategory(cat.id)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      posCategory === cat.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
              {posCatalog.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  disabled={prod.liveStock <= 0}
                  onClick={() => addProductToCart(prod)}
                  className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-blue-50/40 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-slate-900 truncate">{prod.name}</div>
                    <div className="text-[11.5px] text-slate-500 truncate">
                      {prod.variant} · HSN {prod.hsnCode} · GST {prod.gstRate}%
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[13.5px] font-semibold text-slate-900 tabular-nums">{formatINR(prod.sellingPrice)}</div>
                    <div className={`text-[11.5px] tabular-nums ${prod.liveStock <= prod.reorderLevel ? 'text-amber-700 font-medium' : 'text-emerald-700'}`}>
                      {prod.liveStock > 0 ? `${prod.liveStock} in stock` : 'Out of stock'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Invoice Builder */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Customer *</label>
                <div className="flex gap-1.5">
                  <select
                    value={cart.customerId}
                    onChange={(e) => {
                      const c = state.customers.find((x) => x.id === e.target.value);
                      setCart({
                        ...cart,
                        customerId: e.target.value,
                        placeOfSupplyStateCode: c?.stateCode || state.settings.stateCode,
                      });
                    }}
                    className="flex-1 h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
                  >
                    {state.customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setQuickCustOpen(true)}
                    className="px-2.5 h-9 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                    title="Quick add customer"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Invoice Date</label>
                <input
                  type="date"
                  value={cart.date}
                  onChange={(e) => setCart({ ...cart, date: e.target.value })}
                  className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Place of Supply</label>
                <select
                  value={cart.placeOfSupplyStateCode}
                  onChange={(e) => setCart({ ...cart, placeOfSupplyStateCode: e.target.value })}
                  className="w-full h-9 px-2 text-[12.5px] border border-slate-300 rounded-lg bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Tax regime notice */}
            <div className="text-[12px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 flex items-center justify-between">
              <span>
                Tax Regime:{' '}
                <strong className="text-slate-900">
                  {cartTotals.isInterState ? 'Inter-State Supply (IGST)' : 'Intra-State Supply (CGST + SGST)'}
                </strong>
              </span>
              <span className="font-mono text-[11.5px] text-slate-500">
                Shop State: {state.settings.stateCode} → Supply: {cart.placeOfSupplyStateCode}
              </span>
            </div>

            {/* Cart Items */}
            {cart.items.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg py-10 text-center text-[13px] text-slate-500">
                Click any product from the left panel to add it to this bill.
              </div>
            ) : (
              <div className="space-y-2.5">
                {cart.items.map((item, idx) => {
                  const availImeis = availableImeisByProduct.get(item.productId) || [];
                  const lineCalc = cartTotals.items[idx];
                  return (
                    <div key={`${item.productId}_${idx}`} className="border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-12 sm:col-span-4">
                          <div className="text-[13px] font-medium text-slate-900">{item.productName}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.variant} · GST {item.gstRate}%
                          </div>
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <label className="block text-[10.5px] text-slate-500 mb-0.5">Qty</label>
                          <input
                            type="number"
                            min="1"
                            value={item.qty}
                            onChange={(e) => updateCartLine(idx, { qty: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-full h-8 px-2 text-[12.5px] border border-slate-300 rounded tabular-nums"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10.5px] text-slate-500 mb-0.5">Rate (₹)</label>
                          <input
                            type="number"
                            min="0"
                            value={item.unitPrice}
                            onChange={(e) => updateCartLine(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full h-8 px-2 text-[12.5px] border border-slate-300 rounded tabular-nums"
                          />
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <label className="block text-[10.5px] text-slate-500 mb-0.5">Disc (₹)</label>
                          <input
                            type="number"
                            min="0"
                            value={item.discount}
                            disabled={!can('sales', 'discount')}
                            onChange={(e) => updateCartLine(idx, { discount: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full h-8 px-2 text-[12.5px] border border-slate-300 rounded tabular-nums disabled:bg-slate-50"
                          />
                        </div>
                        <div className="col-span-2 flex items-center justify-end gap-1.5">
                          <span className="text-[12.5px] font-semibold text-slate-900 tabular-nums">
                            {formatINR(lineCalc?.total || 0)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCart((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {item.trackImei && (
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-[11px] font-medium text-slate-500 mb-1">
                            Select {item.qty} in-stock IMEI serial(s):
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {(item.imeis || []).map((val, k) => (
                              <select
                                key={k}
                                value={val}
                                onChange={(e) => {
                                  const next = [...item.imeis];
                                  next[k] = e.target.value;
                                  updateCartLine(idx, { imeis: next });
                                }}
                                className="h-8 px-2 text-[12px] font-mono border border-slate-300 rounded bg-slate-50"
                              >
                                <option value="">-- Choose IMEI #{k + 1} --</option>
                                {availImeis.map((im) => (
                                  <option key={im.imei} value={im.imei}>
                                    {im.imei}
                                  </option>
                                ))}
                              </select>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Payment & Totals */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-slate-200">
              <div className="md:col-span-6 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-medium text-slate-700 mb-1">Payment Mode</label>
                    <select
                      value={cart.paymentMode}
                      onChange={(e) => setCart({ ...cart, paymentMode: e.target.value })}
                      className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
                    >
                      <option>UPI</option>
                      <option>Cash</option>
                      <option>Card</option>
                      <option>Bank Transfer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-slate-700 mb-1">Extra Disc (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={cart.extraDiscount}
                      disabled={!can('sales', 'discount')}
                      onChange={(e) => setCart({ ...cart, extraDiscount: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11.5px] font-medium text-slate-700 mb-1">
                    Amount Collected (leave blank for full payment)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={cart.initialPaid}
                    onChange={(e) => setCart({ ...cart, initialPaid: e.target.value })}
                    placeholder={`Full: ${formatINR(cartTotals.grandTotal)}`}
                    className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-medium text-slate-700 mb-1">Notes</label>
                  <input
                    type="text"
                    value={cart.notes}
                    onChange={(e) => setCart({ ...cart, notes: e.target.value })}
                    placeholder="Optional invoice notes..."
                    className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="md:col-span-6 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-[13px] space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Sub Total</span>
                  <span>{formatINR(cartTotals.subTotal, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Discount</span>
                  <span className="text-emerald-700">- {formatINR(cartTotals.discountTotal, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Taxable Value</span>
                  <span>{formatINR(cartTotals.taxableTotal, true)}</span>
                </div>
                {cartTotals.isInterState ? (
                  <div className="flex justify-between">
                    <span className="text-slate-500">IGST</span>
                    <span>{formatINR(cartTotals.igstTotal, true)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-500">CGST</span>
                      <span>{formatINR(cartTotals.cgstTotal, true)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">SGST</span>
                      <span>{formatINR(cartTotals.sgstTotal, true)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 text-[16px] font-bold text-[#1D4ED8]">
                  <span>Grand Total</span>
                  <span>{formatINR(cartTotals.grandTotal, true)}</span>
                </div>
              </div>
            </div>

            {/* POS Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={previewCurrentCart}
                disabled={!cart.items.length}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                Preview Invoice
              </button>
              <button
                type="button"
                onClick={() => submitCart('draft')}
                disabled={!cart.items.length}
                className="px-3.5 py-2 text-[13px] font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Save as Draft
              </button>
              {can('sales', 'confirm') && (
                <button
                  type="button"
                  onClick={() => submitCart('confirmed')}
                  disabled={!cart.items.length}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm &amp; Generate Invoice
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SALES RETURNS / CREDIT NOTES */}
      {tab === 'returns' && (
        <DataTable
          data={state.salesReturns}
          searchPlaceholder="Search credit note, invoice, customer..."
          searchKeys={['returnNumber', 'invoiceNumber', 'customerName', 'reason']}
          emptyTitle="No sales returns recorded"
          emptyDescription="Issue a Credit Note from any confirmed invoice to return stock and adjust the customer balance."
          columns={[
            { key: 'returnNumber', label: 'Credit Note', cellClassName: 'font-mono text-[12.5px] font-medium text-slate-900' },
            { key: 'invoiceNumber', label: 'Original Invoice', cellClassName: 'font-mono text-[12.5px] text-[#1D4ED8]' },
            { key: 'customerName', label: 'Customer' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'reason', label: 'Reason' },
            { key: 'restock', label: 'Inventory', render: (r) => (r.restock ? 'Restocked' : 'Warranty Hold') },
            {
              key: 'total',
              label: 'Credit Value',
              align: 'right',
              render: (r) => formatINR(getReturnTotals(r, state.settings, r.placeOfSupplyStateCode).grandTotal),
            },
          ]}
        />
      )}

      {/* Quick Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title="Quick Add Customer"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setQuickCustOpen(false)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="qc-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Add Customer
            </button>
          </>
        }
      >
        <form id="qc-form" onSubmit={handleQuickCustomer} className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Full Name / Firm *</label>
            <input
              type="text"
              required
              value={quickCust.name}
              onChange={(e) => setQuickCust({ ...quickCust, name: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
            <input
              type="text"
              required
              maxLength={10}
              value={quickCust.phone}
              onChange={(e) => setQuickCust({ ...quickCust, phone: e.target.value.replace(/\D/g, '') })}
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={quickCust.city}
                onChange={(e) => setQuickCust({ ...quickCust, city: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">State</label>
              <select
                value={quickCust.stateCode}
                onChange={(e) => setQuickCust({ ...quickCust, stateCode: e.target.value })}
                className="w-full h-9 px-2 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">GSTIN (optional)</label>
            <input
              type="text"
              value={quickCust.gstin}
              onChange={(e) => setQuickCust({ ...quickCust, gstin: e.target.value.toUpperCase() })}
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>

      {/* Sales Return Modal */}
      <Modal
        open={Boolean(returnInv)}
        onClose={() => setReturnInv(null)}
        title={`Sales Return (Credit Note) · ${returnInv?.invoiceNumber || ''}`}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setReturnInv(null)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="sr-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Issue Credit Note
            </button>
          </>
        }
      >
        {returnInv && (
          <form id="sr-form" onSubmit={handleReturnSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Return Date</label>
                <input
                  type="date"
                  value={returnForm.date}
                  onChange={(e) => setReturnForm({ ...returnForm, date: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Reason</label>
                <input
                  type="text"
                  value={returnForm.reason}
                  onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[13px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={returnForm.restock}
                onChange={(e) => setReturnForm({ ...returnForm, restock: e.target.checked })}
              />
              Restock returned items as sellable (uncheck to place IMEIs on Warranty Hold)
            </label>

            <div className="space-y-2.5">
              {returnInv.items.map((it) =>
                it.trackImei ? (
                  <div key={it.productId} className="border border-slate-200 rounded-lg p-3">
                    <div className="text-[13px] font-medium text-slate-900">{it.productName}</div>
                    <div className="mt-1.5 space-y-1">
                      {(it.imeis || []).map((im) => {
                        const checked = (returnForm.selectedImeis[it.productId] || []).includes(im);
                        return (
                          <label key={im} className="flex items-center gap-2 text-[12px] font-mono cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const cur = returnForm.selectedImeis[it.productId] || [];
                                const next = e.target.checked ? [...cur, im] : cur.filter((x) => x !== im);
                                setReturnForm({
                                  ...returnForm,
                                  selectedImeis: { ...returnForm.selectedImeis, [it.productId]: next },
                                });
                              }}
                            />
                            {im}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div key={it.productId} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium text-slate-900">{it.productName}</div>
                      <div className="text-[11.5px] text-slate-500">Billed qty: {it.qty}</div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.qty}
                      value={returnForm.qtyMap[it.productId] || ''}
                      onChange={(e) =>
                        setReturnForm({
                          ...returnForm,
                          qtyMap: { ...returnForm.qtyMap, [it.productId]: e.target.value },
                        })
                      }
                      placeholder="Qty"
                      className="w-20 h-8 px-2 text-[13px] border border-slate-300 rounded tabular-nums"
                    />
                  </div>
                )
              )}
            </div>
          </form>
        )}
      </Modal>

      {/* A4 Invoice Preview Modal */}
      <InvoicePreviewModal
        open={Boolean(previewData)}
        onClose={() => setPreviewData(null)}
        invoice={previewData?.invoice}
        customer={previewData?.customer}
        settings={state.settings}
        totals={previewData?.totals}
        paidAmount={previewData?.paidAmount || 0}
        balanceAmount={previewData?.balanceAmount || 0}
        onEditDraft={
          previewData?.invoice?.status === 'draft'
            ? () => {
                if (previewData.isUnsaved) {
                  setPreviewData(null);
                  setTab('pos');
                } else {
                  loadDraftIntoPOS(previewData.invoice);
                }
              }
            : null
        }
        onConfirmDraft={
          previewData?.invoice?.status === 'draft' && can('sales', 'confirm')
            ? () => {
                if (previewData.isUnsaved) {
                  submitCart('confirmed');
                } else {
                  const inv = previewData.invoice;
                  const totals = getInvoiceTotals(inv, state.settings);
                  const res = saveSale({ ...inv, initialPaid: totals.grandTotal }, 'confirmed');
                  if (res.ok) {
                    setPreviewData({
                      invoice: res.sale,
                      customer: state.customers.find((c) => c.id === res.sale.customerId),
                      totals,
                      paidAmount: totals.grandTotal,
                      balanceAmount: 0,
                      isUnsaved: false,
                    });
                  }
                }
              }
            : null
        }
      />
    </div>
  );
}
