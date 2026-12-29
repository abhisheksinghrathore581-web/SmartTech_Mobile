import { useState, useMemo, useEffect } from 'react';
import { Plus, Trash2, CheckCircle2, Eye, Pencil, RotateCcw, Ban } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { getPurchasePaymentStatus, getReturnTotals } from '../../services/erpCalculations';
import { formatDate, formatINR, todayISO } from '../../utils/format';
import { calculateDocumentTotals, generateValidIMEI } from '../../utils/gst';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { StatCard } from '../../components/ui/StatCard';

export function PurchasesPage() {
  const {
    state,
    moduleSubIntent,
    clearIntent,
    can,
    savePurchase,
    cancelPurchase,
    createPurchaseReturn,
    requestConfirm,
  } = useERP();

  const [tab, setTab] = useState('bills');
  const [formOpen, setFormOpen] = useState(false);
  const [detailPo, setDetailPo] = useState(null);
  const [returnPo, setReturnPo] = useState(null);
  const [returnForm, setReturnForm] = useState({ date: todayISO(), reason: '', selectedImeis: {}, qtyMap: {} });

  const [form, setForm] = useState({
    id: null,
    supplierId: state.suppliers[0]?.id || '',
    supplierInvoiceNo: '',
    date: todayISO(),
    notes: '',
    initialPaid: 0,
    paymentMode: 'Bank Transfer',
    items: [],
  });

  useEffect(() => {
    if (moduleSubIntent === 'new_purchase') {
      openNewPurchase();
      clearIntent();
    }
  }, [moduleSubIntent]);

  const enrichedPurchases = useMemo(
    () =>
      state.purchases.map((po) => ({
        ...po,
        payInfo: getPurchasePaymentStatus(po, state.payments, state.purchaseReturns, state.settings),
      })),
    [state.purchases, state.payments, state.purchaseReturns, state.settings]
  );

  const summary = useMemo(() => {
    const confirmed = enrichedPurchases.filter((p) => p.status === 'confirmed');
    const total = confirmed.reduce((a, p) => a + p.payInfo.grandTotal, 0);
    const paid = confirmed.reduce((a, p) => a + p.payInfo.paid, 0);
    const due = confirmed.reduce((a, p) => a + p.payInfo.balance, 0);
    return { count: confirmed.length, total, paid, due, drafts: enrichedPurchases.filter((p) => p.status === 'draft').length };
  }, [enrichedPurchases]);

  const openNewPurchase = () => {
    const sup = state.suppliers[0];
    setForm({
      id: null,
      supplierId: sup?.id || '',
      supplierInvoiceNo: '',
      date: todayISO(),
      notes: '',
      initialPaid: 0,
      paymentMode: 'Bank Transfer',
      items: [],
    });
    setFormOpen(true);
  };

  const openEditDraft = (po) => {
    setForm({
      id: po.id,
      purchaseNumber: po.purchaseNumber,
      supplierId: po.supplierId,
      supplierInvoiceNo: po.supplierInvoiceNo || '',
      date: po.date,
      notes: po.notes || '',
      initialPaid: 0,
      paymentMode: 'Bank Transfer',
      items: po.items.map((it) => ({ ...it, imeis: [...(it.imeis || [])] })),
    });
    setFormOpen(true);
  };

  const addItemLine = (productId) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: prod.id,
          productName: prod.name,
          variant: prod.variant || '',
          hsnCode: prod.hsnCode || '8517',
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

  const selectedSupplier = state.suppliers.find((s) => s.id === form.supplierId);
  const liveTotals = useMemo(
    () =>
      calculateDocumentTotals(
        form.items,
        state.settings.stateCode,
        selectedSupplier?.stateCode || state.settings.stateCode,
        0
      ),
    [form.items, selectedSupplier, state.settings.stateCode]
  );

  const handleSave = (status) => {
    if (!form.supplierId) return;
    if (!form.items.length) return;
    const res = savePurchase(
      {
        ...form,
        items: form.items.map((it) => ({
          ...it,
          qty: Math.max(1, Number(it.qty) || 1),
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
          discount: Math.max(0, Number(it.discount) || 0),
          imeis: it.trackImei ? (it.imeis || []).map((x) => x.trim()) : [],
        })),
      },
      status
    );
    if (res.ok) setFormOpen(false);
  };

  const openReturnModal = (po) => {
    setReturnPo(po);
    setReturnForm({ date: todayISO(), reason: 'Defective / Excess units', selectedImeis: {}, qtyMap: {} });
  };

  const handleReturnSubmit = (e) => {
    e.preventDefault();
    if (!returnPo) return;
    const items = [];
    for (const it of returnPo.items) {
      if (it.trackImei) {
        const chosen = (returnForm.selectedImeis[it.productId] || []).filter(Boolean);
        if (chosen.length > 0) {
          items.push({ ...it, qty: chosen.length, imeis: chosen });
        }
      } else {
        const q = Number(returnForm.qtyMap[it.productId]) || 0;
        if (q > 0) {
          items.push({ ...it, qty: q, imeis: [] });
        }
      }
    }
    const res = createPurchaseReturn({
      purchaseId: returnPo.id,
      date: returnForm.date,
      reason: returnForm.reason,
      items,
    });
    if (res.ok) setReturnPo(null);
  };

  const availableImeisForPo = (po, productId) =>
    state.imeis.filter((i) => i.purchaseId === po.id && i.productId === productId && i.status === 'in_stock');

  return (
    <div>
      <PageHeader
        title="Purchase Management"
        subtitle="Record supplier GST bills, register IMEI serial numbers into stock, and process purchase returns"
        tabs={[
          { key: 'bills', label: 'Purchase Bills', count: state.purchases.length },
          { key: 'returns', label: 'Purchase Returns (Debit Notes)', count: state.purchaseReturns.length },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          can('purchases', 'create') && (
            <button
              type="button"
              onClick={openNewPurchase}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Purchase
            </button>
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <StatCard label="Confirmed Purchases" value={formatINR(summary.total)} subtext={`${summary.count} bills · ${summary.drafts} draft`} />
        <StatCard label="Supplier Paid" value={formatINR(summary.paid)} subtext="Linked payments settled" />
        <StatCard label="Payable Balance" value={formatINR(summary.due)} subtext="Pending to distributors" />
        <StatCard label="Debit Notes" value={String(state.purchaseReturns.length)} subtext="Purchase returns recorded" />
      </div>

      {tab === 'bills' && (
        <DataTable
          data={enrichedPurchases}
          searchPlaceholder="Search PO number, supplier, invoice ref..."
          searchKeys={['purchaseNumber', 'supplierName', 'supplierInvoiceNo']}
          filters={[
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'confirmed', label: 'Confirmed' },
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
                  <div className="font-mono text-[12.5px] font-medium text-[#1D4ED8]">{r.purchaseNumber}</div>
                  {r.supplierInvoiceNo && <div className="text-[11px] text-slate-500 font-mono">Bill: {r.supplierInvoiceNo}</div>}
                </div>
              ),
            },
            {
              key: 'supplierName',
              label: 'Supplier',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.supplierName}</div>
                  <div className="text-[11px] text-slate-500">
                    {r.supplierStateCode !== state.settings.stateCode ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}
                  </div>
                </div>
              ),
            },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            {
              key: 'total',
              label: 'Total',
              align: 'right',
              sortValue: (r) => r.payInfo.grandTotal,
              render: (r) => <span className="font-medium text-slate-900">{formatINR(r.payInfo.grandTotal)}</span>,
            },
            {
              key: 'balance',
              label: 'Balance',
              align: 'right',
              sortValue: (r) => r.payInfo.balance,
              render: (r) =>
                r.payInfo.balance > 0 ? (
                  <span className="text-amber-700 font-medium">{formatINR(r.payInfo.balance)}</span>
                ) : (
                  '—'
                ),
            },
            {
              key: 'status',
              label: 'Status',
              render: (r) => <StatusText status={r.status === 'confirmed' ? r.payInfo.label : r.status} />,
            },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setDetailPo(r)}
                    className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                    title="View details"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {r.status === 'draft' && can('purchases', 'edit') && (
                    <button
                      type="button"
                      onClick={() => openEditDraft(r)}
                      className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                      title="Edit draft"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {r.status === 'confirmed' && can('purchases', 'return') && (
                    <button
                      type="button"
                      onClick={() => openReturnModal(r)}
                      className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                      title="Create purchase return"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {r.status !== 'cancelled' && can('purchases', 'cancel') && (
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirm({
                          title: `Cancel ${r.purchaseNumber}?`,
                          message:
                            r.status === 'confirmed'
                              ? 'This reverses accessory stock and marks unsold IMEIs from this bill as cancelled. Blocked if any handset is already sold.'
                              : 'This cancels the draft purchase order.',
                          confirmLabel: 'Cancel Purchase',
                          variant: 'danger',
                          onConfirm: () => cancelPurchase(r.id),
                        })
                      }
                      className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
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

      {tab === 'returns' && (
        <DataTable
          data={state.purchaseReturns}
          searchPlaceholder="Search debit note, PO, supplier..."
          searchKeys={['returnNumber', 'purchaseNumber', 'supplierName', 'reason']}
          emptyTitle="No purchase returns yet"
          emptyDescription="Use the return action on any confirmed purchase bill to issue a Debit Note."
          columns={[
            { key: 'returnNumber', label: 'Debit Note', cellClassName: 'font-mono text-[12.5px] font-medium text-slate-900' },
            { key: 'purchaseNumber', label: 'Against PO', cellClassName: 'font-mono text-[12.5px] text-[#1D4ED8]' },
            { key: 'supplierName', label: 'Supplier' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'reason', label: 'Reason' },
            {
              key: 'amount',
              label: 'Return Value',
              align: 'right',
              render: (r) => formatINR(getReturnTotals(r, state.settings, r.supplierStateCode).grandTotal),
            },
          ]}
        />
      )}

      {/* New / Edit Purchase Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? `Edit Draft Purchase · ${form.purchaseNumber || ''}` : 'New Purchase Bill'}
        subtitle="Draft bills do not change stock. Confirming adds IMEIs and accessory quantities immediately."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!form.items.length}
              onClick={() => handleSave('draft')}
              className="px-4 py-2 text-[13px] font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
            >
              Save as Draft
            </button>
            {can('purchases', 'confirm') && (
              <button
                type="button"
                disabled={!form.items.length}
                onClick={() => handleSave('confirmed')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirm &amp; Add Stock
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Supplier *</label>
              <select
                value={form.supplierId}
                onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.stateCode === state.settings.stateCode ? 'Intra-State' : 'IGST'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Supplier Bill / Ref No.</label>
              <input
                type="text"
                value={form.supplierInvoiceNo}
                onChange={(e) => setForm({ ...form, supplierInvoiceNo: e.target.value })}
                placeholder="e.g. MTD/26/1209"
                className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Purchase Date</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Add Product Picker */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-200">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  addItemLine(e.target.value);
                  e.target.value = '';
                }
              }}
              className="flex-1 h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-slate-50"
            >
              <option value="">+ Select product to add to purchase bill...</option>
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.variant}) — {p.trackImei ? 'IMEI Tracked' : 'Qty'} · Cost {formatINR(p.purchasePrice)}
                </option>
              ))}
            </select>
          </div>

          {/* Line Items */}
          {form.items.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-lg py-8 text-center text-[13px] text-slate-500">
              Add one or more phones or accessories above to build this purchase bill.
            </div>
          ) : (
            <div className="space-y-3">
              {form.items.map((item, idx) => (
                <div key={`${item.productId}_${idx}`} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/40 space-y-2.5">
                  <div className="grid grid-cols-12 gap-2.5 items-end">
                    <div className="col-span-12 sm:col-span-4">
                      <div className="text-[13px] font-medium text-slate-900">{item.productName}</div>
                      <div className="text-[11.5px] text-slate-500">
                        {item.variant} · HSN {item.hsnCode} · {item.trackImei ? 'IMEI Serial' : 'Qty Stock'}
                      </div>
                    </div>
                    <div className="col-span-3 sm:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-0.5">Qty</label>
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={(e) => updateLine(idx, { qty: Number(e.target.value) })}
                        className="w-full h-8 px-2 text-[13px] border border-slate-300 rounded bg-white tabular-nums"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-0.5">Cost Price (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={item.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })}
                        className="w-full h-8 px-2 text-[13px] border border-slate-300 rounded bg-white tabular-nums"
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-0.5">GST %</label>
                      <select
                        value={item.gstRate}
                        onChange={(e) => updateLine(idx, { gstRate: Number(e.target.value) })}
                        className="w-full h-8 px-2 text-[13px] border border-slate-300 rounded bg-white"
                      >
                        {[0, 5, 12, 18, 28].map((r) => (
                          <option key={r} value={r}>{r}%</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-2">
                      <span className="text-[12.5px] font-semibold text-slate-900 tabular-nums">
                        {formatINR(liveTotals.items[idx]?.total || 0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {item.trackImei && (
                    <div className="pt-2 border-t border-slate-200/80">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11.5px] font-medium text-slate-600">
                          Enter {item.qty} unique 15-digit IMEI number(s) (required to confirm):
                        </span>
                        <button
                          type="button"
                          onClick={() => fillDemoImeis(idx)}
                          className="text-[11.5px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          Auto-fill valid demo IMEIs
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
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
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                  placeholder="Optional remarks..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Paid Immediately (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.initialPaid}
                    onChange={(e) => setForm({ ...form, initialPaid: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={form.paymentMode}
                    onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                  >
                    <option>Bank Transfer</option>
                    <option>UPI</option>
                    <option>Cash</option>
                    <option>Card</option>
                  </select>
                </div>
              </div>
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
        subtitle={detailPo ? `${detailPo.supplierName} · ${formatDate(detailPo.date)}` : ''}
        size="lg"
      >
        {detailPo && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <div className="text-slate-500">Status</div>
                <StatusText status={detailPo.status} />
              </div>
              <div>
                <div className="text-slate-500">Supplier Bill</div>
                <div className="font-mono text-slate-900">{detailPo.supplierInvoiceNo || '-'}</div>
              </div>
              <div>
                <div className="text-slate-500">Paid</div>
                <div className="font-medium text-emerald-700 tabular-nums">{formatINR(detailPo.payInfo.paid)}</div>
              </div>
              <div>
                <div className="text-slate-500">Balance Due</div>
                <div className="font-medium text-amber-700 tabular-nums">{formatINR(detailPo.payInfo.balance)}</div>
              </div>
            </div>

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
                  {detailPo.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{it.productName}</div>
                        <div className="text-[11px] text-slate-500">{it.variant}</div>
                        {it.imeis?.length > 0 && (
                          <div className="text-[10.5px] font-mono text-slate-600 mt-1">
                            IMEIs: {it.imeis.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums">{it.qty}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.unitPrice)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.gstRate}%</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">
                        {formatINR(it.qty * it.unitPrice * (1 + it.gstRate / 100))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Purchase Return Modal */}
      <Modal
        open={Boolean(returnPo)}
        onClose={() => setReturnPo(null)}
        title={`Purchase Return (Debit Note) · ${returnPo?.purchaseNumber || ''}`}
        subtitle="Only unsold IMEIs and currently available accessory stock can be returned."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReturnPo(null)}
              className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="po-return-form"
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Record Return
            </button>
          </>
        }
      >
        {returnPo && (
          <form id="po-return-form" onSubmit={handleReturnSubmit} className="space-y-4">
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

            <div className="space-y-3">
              {returnPo.items.map((it) => {
                if (it.trackImei) {
                  const avail = availableImeisForPo(returnPo, it.productId);
                  return (
                    <div key={it.productId} className="border border-slate-200 rounded-lg p-3">
                      <div className="text-[13px] font-medium text-slate-900">{it.productName}</div>
                      {avail.length === 0 ? (
                        <div className="text-[12px] text-slate-500 mt-1">All units sold or already returned.</div>
                      ) : (
                        <div className="mt-2 space-y-1">
                          {avail.map((im) => {
                            const checked = (returnForm.selectedImeis[it.productId] || []).includes(im.imei);
                            return (
                              <label key={im.imei} className="flex items-center gap-2 text-[12px] font-mono cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const cur = returnForm.selectedImeis[it.productId] || [];
                                    const next = e.target.checked
                                      ? [...cur, im.imei]
                                      : cur.filter((x) => x !== im.imei);
                                    setReturnForm({
                                      ...returnForm,
                                      selectedImeis: { ...returnForm.selectedImeis, [it.productId]: next },
                                    });
                                  }}
                                />
                                {im.imei}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={it.productId} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium text-slate-900">{it.productName}</div>
                      <div className="text-[11.5px] text-slate-500">Purchased qty: {it.qty}</div>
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
                );
              })}
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
