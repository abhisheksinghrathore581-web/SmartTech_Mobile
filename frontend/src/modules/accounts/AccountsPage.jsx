import { useState, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import {
  getCustomerBalance,
  getInvoicePaymentStatus,
  getInvoiceTotals,
  getPurchasePaymentStatus,
  getPurchaseTotals,
  getSupplierBalance,
} from '../../services/erpCalculations';
import { formatDate, formatINR, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { Modal } from '../../components/ui/Modal';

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

export function AccountsPage() {
  const { state, can, recordPayment, deletePayment, saveRecord, deleteRecord, requestConfirm, notify } = useERP();
  const [tab, setTab] = useState('balances');
  const [payModal, setPayModal] = useState(null); // { type: 'customer_receipt' | 'supplier_payment' }
  const [payForm, setPayForm] = useState({});
  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({});
  const [ledgerType, setLedgerType] = useState('customer');
  const [ledgerPartyId, setLedgerPartyId] = useState(state.customers[1]?.id || state.customers[0]?.id || '');

  const customerBalances = useMemo(
    () =>
      state.customers
        .map((c) => ({ ...c, balance: getCustomerBalance(c.id, state) }))
        .sort((a, b) => b.balance - a.balance),
    [state]
  );

  const supplierBalances = useMemo(
    () =>
      state.suppliers
        .map((s) => ({ ...s, balance: getSupplierBalance(s.id, state) }))
        .sort((a, b) => b.balance - a.balance),
    [state]
  );

  const totalReceivable = customerBalances.reduce((a, c) => a + Math.max(0, c.balance), 0);
  const totalPayable = supplierBalances.reduce((a, s) => a + Math.max(0, s.balance), 0);
  const totalReceived = state.payments
    .filter((p) => p.type === 'customer_receipt')
    .reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const totalExpenses = state.expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);

  const openPaymentModal = (type, partyId = '') => {
    const list = type === 'customer_receipt' ? state.customers : state.suppliers;
    const defaultParty = partyId || list[0]?.id || '';
    setPayForm({
      type,
      partyId: defaultParty,
      refId: '',
      date: todayISO(),
      amount: '',
      mode: type === 'customer_receipt' ? 'UPI' : 'Bank Transfer',
      reference: '',
      notes: '',
    });
    setPayModal({ type });
  };

  const openRefs = useMemo(() => {
    if (!payModal) return [];
    if (payForm.type === 'customer_receipt') {
      return state.sales
        .filter((s) => s.status === 'confirmed' && s.customerId === payForm.partyId)
        .map((s) => ({
          id: s.id,
          label: s.invoiceNumber,
          balance: getInvoicePaymentStatus(s, state.payments, state.salesReturns, state.settings).balance,
        }))
        .filter((r) => r.balance > 0);
    }
    return state.purchases
      .filter((p) => p.status === 'confirmed' && p.supplierId === payForm.partyId)
      .map((p) => ({
        id: p.id,
        label: p.purchaseNumber,
        balance: getPurchasePaymentStatus(p, state.payments, state.purchaseReturns, state.settings).balance,
      }))
      .filter((r) => r.balance > 0);
  }, [payModal, payForm.type, payForm.partyId, state]);

  const handlePaySubmit = (e) => {
    e.preventDefault();
    const amount = Number(payForm.amount) || 0;
    if (amount <= 0) {
      notify('Enter a payment amount greater than zero.', 'error');
      return;
    }
    const partyList = payForm.type === 'customer_receipt' ? state.customers : state.suppliers;
    const party = partyList.find((p) => p.id === payForm.partyId);
    recordPayment({
      ...payForm,
      partyName: party?.name || 'Unknown',
      amount,
    });
    setPayModal(null);
  };

  const handleExpSubmit = (e) => {
    e.preventDefault();
    if (!expForm.description?.trim() || Number(expForm.amount) <= 0) {
      notify('Enter valid expense description and amount.', 'error');
      return;
    }
    saveRecord('expenses', { ...expForm, amount: Number(expForm.amount) }, 'Expense');
    setExpModal(false);
  };

  // Party Ledger statement
  const ledgerRows = useMemo(() => {
    const rows = [];
    if (ledgerType === 'customer') {
      state.sales
        .filter((s) => s.customerId === ledgerPartyId && s.status === 'confirmed')
        .forEach((s) =>
          rows.push({
            id: `s_${s.id}`,
            date: s.date,
            particular: `Sales Invoice ${s.invoiceNumber}`,
            debit: getInvoiceTotals(s, state.settings).grandTotal,
            credit: 0,
          })
        );
      state.payments
        .filter((p) => p.type === 'customer_receipt' && p.partyId === ledgerPartyId)
        .forEach((p) =>
          rows.push({
            id: `p_${p.id}`,
            date: p.date,
            particular: `Receipt (${p.mode}${p.refNumber ? ` · ${p.refNumber}` : ''})`,
            debit: 0,
            credit: Number(p.amount) || 0,
          })
        );
    } else {
      state.purchases
        .filter((p) => p.supplierId === ledgerPartyId && p.status === 'confirmed')
        .forEach((p) =>
          rows.push({
            id: `po_${p.id}`,
            date: p.date,
            particular: `Purchase Bill ${p.purchaseNumber}`,
            debit: 0,
            credit: getPurchaseTotals(p, state.settings).grandTotal,
          })
        );
      state.payments
        .filter((p) => p.type === 'supplier_payment' && p.partyId === ledgerPartyId)
        .forEach((p) =>
          rows.push({
            id: `sp_${p.id}`,
            date: p.date,
            particular: `Payment (${p.mode}${p.refNumber ? ` · ${p.refNumber}` : ''})`,
            debit: Number(p.amount) || 0,
            credit: 0,
          })
        );
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    return rows.map((r) => {
      running += ledgerType === 'customer' ? r.debit - r.credit : r.credit - r.debit;
      return { ...r, balance: running };
    });
  }, [ledgerType, ledgerPartyId, state]);

  return (
    <div>
      <PageHeader
        title="Accounts & Payments"
        subtitle="Track customer receipts, supplier payouts, outstanding balances, store expenses, and party ledgers"
        tabs={[
          { key: 'balances', label: 'Outstanding Balances' },
          { key: 'receipts', label: 'Customer Receipts', count: state.payments.filter((p) => p.type === 'customer_receipt').length },
          { key: 'payouts', label: 'Supplier Payments', count: state.payments.filter((p) => p.type === 'supplier_payment').length },
          { key: 'expenses', label: 'Expenses', count: state.expenses.length },
          { key: 'ledger', label: 'Party Ledger' },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          can('accounts', 'create') && (
            <>
              <button
                type="button"
                onClick={() => openPaymentModal('supplier_payment')}
                className="px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Pay Supplier
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpForm({ date: todayISO(), category: 'Shop Rent', description: '', amount: '', mode: 'Bank Transfer', paidTo: '', reference: '' });
                  setExpModal(true);
                }}
                className="px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Log Expense
              </button>
              <button
                type="button"
                onClick={() => openPaymentModal('customer_receipt')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Receive Payment
              </button>
            </>
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <StatCard label="Total Receivables" value={formatINR(totalReceivable)} subtext="Pending from customers" />
        <StatCard label="Total Payables" value={formatINR(totalPayable)} subtext="Owed to suppliers" />
        <StatCard label="Collections Recorded" value={formatINR(totalReceived)} subtext="Customer receipts" />
        <StatCard label="Operating Expenses" value={formatINR(totalExpenses)} subtext={`${state.expenses.length} entries`} />
      </div>

      {tab === 'balances' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-slate-900">Customer Receivables</h2>
              <span className="text-[12.5px] font-semibold text-red-700 tabular-nums">{formatINR(totalReceivable)}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {customerBalances.filter((c) => c.balance > 0).length === 0 ? (
                <div className="p-6 text-center text-[13px] text-slate-500">All customer accounts are settled.</div>
              ) : (
                customerBalances
                  .filter((c) => c.balance > 0)
                  .map((c) => (
                    <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[13px] font-medium text-slate-900">{c.name}</div>
                        <div className="text-[11.5px] font-mono text-slate-500">{c.phone}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[13.5px] font-semibold text-red-700 tabular-nums">{formatINR(c.balance)}</span>
                        {can('accounts', 'create') && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal('customer_receipt', c.id)}
                            className="text-[12px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            Collect
                          </button>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-slate-900">Supplier Payables</h2>
              <span className="text-[12.5px] font-semibold text-amber-700 tabular-nums">{formatINR(totalPayable)}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {supplierBalances.filter((s) => s.balance > 0).length === 0 ? (
                <div className="p-6 text-center text-[13px] text-slate-500">All supplier accounts are settled.</div>
              ) : (
                supplierBalances
                  .filter((s) => s.balance > 0)
                  .map((s) => (
                    <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[13px] font-medium text-slate-900">{s.name}</div>
                        <div className="text-[11.5px] text-slate-500">{s.city} · Terms: {s.paymentTerms}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[13.5px] font-semibold text-amber-700 tabular-nums">{formatINR(s.balance)}</span>
                        {can('accounts', 'create') && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal('supplier_payment', s.id)}
                            className="text-[12px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            Pay
                          </button>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {(tab === 'receipts' || tab === 'payouts') && (
        <DataTable
          data={state.payments.filter((p) => p.type === (tab === 'receipts' ? 'customer_receipt' : 'supplier_payment'))}
          searchPlaceholder="Search party, ref number, mode..."
          searchKeys={['partyName', 'refNumber', 'mode', 'reference', 'notes']}
          filters={[
            {
              key: 'mode',
              label: 'Mode',
              options: ['UPI', 'Cash', 'Card', 'Bank Transfer'].map((m) => ({ value: m, label: m })),
            },
          ]}
          columns={[
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'partyName', label: tab === 'receipts' ? 'Customer' : 'Supplier', render: (r) => <span className="font-medium text-slate-900">{r.partyName}</span> },
            { key: 'refNumber', label: 'Against Doc', cellClassName: 'font-mono text-[12px] text-[#1D4ED8]' },
            { key: 'mode', label: 'Mode' },
            { key: 'reference', label: 'Txn Ref', cellClassName: 'font-mono text-[12px] text-slate-600' },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.amount)}</span> },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) =>
                can('accounts', 'delete') && (
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Delete payment entry?',
                        message: `Remove ${formatINR(r.amount)} entry for ${r.partyName}? Their outstanding balance will update immediately.`,
                        confirmLabel: 'Delete',
                        variant: 'danger',
                        onConfirm: () => deletePayment(r.id),
                      })
                    }
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ),
            },
          ]}
        />
      )}

      {tab === 'expenses' && (
        <DataTable
          data={state.expenses}
          searchPlaceholder="Search expense description, category, payee..."
          searchKeys={['category', 'description', 'paidTo', 'reference']}
          filters={[
            {
              key: 'category',
              label: 'Category',
              options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
            },
          ]}
          columns={[
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'category', label: 'Category', render: (r) => <span className="font-medium text-slate-900">{r.category}</span> },
            { key: 'description', label: 'Description' },
            { key: 'paidTo', label: 'Paid To' },
            { key: 'mode', label: 'Mode' },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.amount)}</span> },
            {
              key: 'actions',
              label: '',
              sortable: false,
              align: 'right',
              render: (r) =>
                can('accounts', 'delete') && (
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Delete expense?',
                        message: `Delete "${r.description}" (${formatINR(r.amount)})?`,
                        confirmLabel: 'Delete',
                        variant: 'danger',
                        onConfirm: () => deleteRecord('expenses', r.id, 'Expense'),
                      })
                    }
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ),
            },
          ]}
        />
      )}

      {tab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <select
              value={ledgerType}
              onChange={(e) => {
                const t = e.target.value;
                setLedgerType(t);
                setLedgerPartyId(t === 'customer' ? state.customers[0]?.id || '' : state.suppliers[0]?.id || '');
              }}
              className="h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option value="customer">Customer Ledger</option>
              <option value="supplier">Supplier Ledger</option>
            </select>
            <select
              value={ledgerPartyId}
              onChange={(e) => setLedgerPartyId(e.target.value)}
              className="h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white min-w-[220px]"
            >
              {(ledgerType === 'customer' ? state.customers : state.suppliers).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Particulars</th>
                  <th className="px-4 py-2.5 text-right">Debit (₹)</th>
                  <th className="px-4 py-2.5 text-right">Credit (₹)</th>
                  <th className="px-4 py-2.5 text-right">Closing Balance</th>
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
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{formatDate(r.date)}</td>
                      <td className="px-4 py-2.5 text-slate-900">{r.particular}</td>
                      <td className="px-4 py-2.5 text-right">{r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                      <td className="px-4 py-2.5 text-right">{r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900">{formatINR(r.balance)}</td>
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
        onClose={() => setPayModal(null)}
        title={payForm.type === 'customer_receipt' ? 'Record Customer Receipt' : 'Record Supplier Payment'}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="pay-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Save Payment
            </button>
          </>
        }
      >
        <form id="pay-form" onSubmit={handlePaySubmit} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">
              {payForm.type === 'customer_receipt' ? 'Customer' : 'Supplier'}
            </label>
            <select
              value={payForm.partyId || ''}
              onChange={(e) => setPayForm({ ...payForm, partyId: e.target.value, refId: '' })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {(payForm.type === 'customer_receipt' ? state.customers : state.suppliers).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Link to Open Document (Optional)</label>
            <select
              value={payForm.refId || ''}
              onChange={(e) => {
                const ref = openRefs.find((r) => r.id === e.target.value);
                setPayForm({ ...payForm, refId: e.target.value, amount: ref ? ref.balance : payForm.amount });
              }}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option value="">On Account / Unallocated</option>
              {openRefs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} — Due {formatINR(r.balance)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="1"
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
              <select
                value={payForm.mode || 'UPI'}
                onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option>UPI</option>
                <option>Cash</option>
                <option>Card</option>
                <option>Bank Transfer</option>
              </select>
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
        onClose={() => setExpModal(false)}
        title="Log Operating Expense"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setExpModal(false)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="exp-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Save Expense
            </button>
          </>
        }
      >
        <form id="exp-form" onSubmit={handleExpSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Category</label>
              <select
                value={expForm.category || 'Shop Rent'}
                onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                className="w-full h-9 px-2 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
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
                min="1"
                value={expForm.amount || ''}
                onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Mode</label>
              <select
                value={expForm.mode || 'Bank Transfer'}
                onChange={(e) => setExpForm({ ...expForm, mode: e.target.value })}
                className="w-full h-9 px-2 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option>Bank Transfer</option>
                <option>UPI</option>
                <option>Cash</option>
                <option>Card</option>
              </select>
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
