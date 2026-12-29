import { useState, useMemo } from 'react';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { formatDate, formatINR, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';

const JOB_STATUSES = ['Received', 'Diagnosing', 'Waiting Parts', 'Repairing', 'Ready', 'Delivered', 'Replaced', 'Cancelled'];

export function WarrantyPage() {
  const { state, can, saveWarrantyJob, deleteRecord, requestConfirm, notify } = useERP();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [imeiLookup, setImeiLookup] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [form, setForm] = useState({});

  const metrics = useMemo(() => {
    const active = state.warranties.filter((w) => !['Delivered', 'Replaced', 'Cancelled'].includes(w.status)).length;
    const waiting = state.warranties.filter((w) => w.status === 'Waiting Parts').length;
    const ready = state.warranties.filter((w) => w.status === 'Ready').length;
    const completed = state.warranties.filter((w) => ['Delivered', 'Replaced'].includes(w.status)).length;
    return { active, waiting, ready, completed };
  }, [state.warranties]);

  const handleLookup = (e) => {
    e.preventDefault();
    const q = imeiLookup.trim();
    if (!q) return;
    const rec = state.imeis.find((im) => im.imei === q);
    if (!rec) {
      setLookupResult({ notFound: true, query: q });
      return;
    }
    const today = todayISO();
    const inWarranty = rec.warrantyExpiry ? rec.warrantyExpiry >= today : false;
    setLookupResult({ rec, inWarranty });
  };

  const openNewJob = (prefillImei = null) => {
    setEditing(null);
    setForm({
      dateReceived: todayISO(),
      expectedDate: todayISO(),
      customerId: prefillImei?.customerId || state.customers[1]?.id || state.customers[0]?.id || '',
      customerName: prefillImei?.customerName || '',
      customerPhone: state.customers.find((c) => c.id === prefillImei?.customerId)?.phone || '',
      productName: prefillImei ? `${prefillImei.productName} (${prefillImei.variant})` : '',
      imei: prefillImei?.imei || '',
      invoiceNumber: prefillImei?.invoiceNumber || '',
      warrantyType: 'Brand Warranty',
      issue: '',
      diagnosis: '',
      status: 'Received',
      estimatedCost: 0,
      finalCost: 0,
      assignedTo: state.staff[0]?.name || '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditJob = (job) => {
    setEditing(job);
    setForm({ ...job });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.productName.trim() || !form.issue.trim()) {
      notify('Product name and reported issue are required.', 'error');
      return;
    }
    const cust = state.customers.find((c) => c.id === form.customerId);
    saveWarrantyJob({
      ...form,
      customerName: form.customerName || cust?.name || 'Walk-in Customer',
      customerPhone: form.customerPhone || cust?.phone || '',
      estimatedCost: Number(form.estimatedCost) || 0,
      finalCost: Number(form.finalCost) || 0,
    });
    setModalOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Warranty & Service Management"
        subtitle="Verify IMEI warranty eligibility and manage repair job cards from intake to delivery"
        actions={
          can('warranty', 'create') && (
            <button
              type="button"
              onClick={() => openNewJob()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Service Job
            </button>
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <StatCard label="Active Service Jobs" value={String(metrics.active)} subtext="In progress / diagnostics" />
        <StatCard label="Waiting for Parts" value={String(metrics.waiting)} subtext="Pending OEM spares" />
        <StatCard label="Ready for Pickup" value={String(metrics.ready)} subtext="Notify customers" />
        <StatCard label="Delivered / Replaced" value={String(metrics.completed)} subtext="Closed warranty claims" />
      </div>

      {/* IMEI Warranty Eligibility Checker */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 mb-5">
        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="text-[13.5px] font-semibold text-slate-900 shrink-0">IMEI Warranty Lookup</div>
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={imeiLookup}
              onChange={(e) => setImeiLookup(e.target.value.replace(/\D/g, '').slice(0, 15))}
              placeholder="Enter 15-digit IMEI number..."
              className="w-full h-9 pl-8.5 pr-3 text-[13px] font-mono bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <button
            type="submit"
            className="px-4 h-9 text-[13px] font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
          >
            Check Warranty
          </button>
          {state.imeis.find((i) => i.status === 'sold') && (
            <button
              type="button"
              onClick={() => {
                const sample = state.imeis.find((i) => i.status === 'sold');
                setImeiLookup(sample.imei);
                setLookupResult({ rec: sample, inWarranty: sample.warrantyExpiry >= todayISO() });
              }}
              className="text-[12px] text-[#1D4ED8] hover:underline cursor-pointer shrink-0"
            >
              Try sold IMEI
            </button>
          )}
        </form>

        {lookupResult && (
          <div className="mt-3 pt-3 border-t border-slate-100 text-[13px]">
            {lookupResult.notFound ? (
              <span className="text-red-700">No inventory record found for IMEI {lookupResult.query}.</span>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-900">
                    {lookupResult.rec.productName} ({lookupResult.rec.variant}) ·{' '}
                    <span className="font-mono text-[12px]">{lookupResult.rec.imei}</span>
                  </div>
                  <div className="text-[12px] text-slate-600">
                    Status: <StatusText status={lookupResult.rec.status} />
                    {lookupResult.rec.invoiceNumber && (
                      <>
                        {' · '}Invoice: <span className="font-mono">{lookupResult.rec.invoiceNumber}</span> · Customer:{' '}
                        {lookupResult.rec.customerName} · Sold: {formatDate(lookupResult.rec.soldDate)}
                      </>
                    )}
                    {lookupResult.rec.warrantyExpiry && (
                      <>
                        {' · '}Warranty till <strong>{formatDate(lookupResult.rec.warrantyExpiry)}</strong>{' '}
                        <span className={lookupResult.inWarranty ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                          ({lookupResult.inWarranty ? 'Eligible' : 'Expired'})
                        </span>
                      </>
                    )}
                  </div>
                </div>
                {lookupResult.rec.status === 'sold' && can('warranty', 'create') && (
                  <button
                    type="button"
                    onClick={() => openNewJob(lookupResult.rec)}
                    className="px-3 py-1.5 text-[12.5px] font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer shrink-0"
                  >
                    Create Service Job
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Service Jobs Table */}
      <DataTable
        data={state.warranties}
        searchPlaceholder="Search job number, customer, IMEI, issue..."
        searchKeys={['jobNumber', 'customerName', 'customerPhone', 'productName', 'imei', 'invoiceNumber', 'issue']}
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: JOB_STATUSES.map((s) => ({ value: s, label: s })),
          },
          {
            key: 'warrantyType',
            label: 'Type',
            options: [
              { value: 'Brand Warranty', label: 'Brand Warranty' },
              { value: 'Store Warranty', label: 'Store Warranty' },
              { value: 'Paid Service', label: 'Paid Service' },
            ],
          },
        ]}
        columns={[
          {
            key: 'jobNumber',
            label: 'Job Card',
            render: (r) => (
              <div>
                <div className="font-mono text-[12.5px] font-medium text-[#1D4ED8]">{r.jobNumber}</div>
                <div className="text-[11px] text-slate-500">{formatDate(r.dateReceived)}</div>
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
          {
            key: 'productName',
            label: 'Device & IMEI',
            render: (r) => (
              <div>
                <div className="text-slate-900 truncate max-w-[200px]">{r.productName}</div>
                {r.imei && <div className="text-[11px] font-mono text-slate-500">{r.imei}</div>}
              </div>
            ),
          },
          { key: 'warrantyType', label: 'Type' },
          {
            key: 'issue',
            label: 'Issue',
            render: (r) => <span className="text-[12.5px] text-slate-600 line-clamp-2 max-w-[220px]">{r.issue}</span>,
          },
          {
            key: 'estimatedCost',
            label: 'Est. / Final',
            align: 'right',
            render: (r) => (
              <div className="tabular-nums text-[12.5px]">
                {r.finalCost > 0 ? formatINR(r.finalCost) : r.estimatedCost > 0 ? `Est. ${formatINR(r.estimatedCost)}` : 'Free / Warranty'}
              </div>
            ),
          },
          { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
          {
            key: 'actions',
            label: 'Actions',
            sortable: false,
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-1">
                {can('warranty', 'edit') && (
                  <button
                    type="button"
                    onClick={() => openEditJob(r)}
                    className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                    title="Update job"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                {can('warranty', 'delete') && (
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: `Delete ${r.jobNumber}?`,
                        message: 'Are you sure you want to remove this service job card?',
                        confirmLabel: 'Delete',
                        variant: 'danger',
                        onConfirm: () => deleteRecord('warranties', r.id, 'Service Job'),
                      })
                    }
                    className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      {/* Service Job Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Update Service Job · ${editing.jobNumber}` : 'Log Warranty / Repair Job'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="war-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Save Job Card
            </button>
          </>
        }
      >
        <form id="war-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Customer</label>
            <select
              value={form.customerId || ''}
              onChange={(e) => {
                const c = state.customers.find((x) => x.id === e.target.value);
                setForm({
                  ...form,
                  customerId: e.target.value,
                  customerName: c?.name || '',
                  customerPhone: c?.phone || '',
                });
              }}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">IMEI / Serial</label>
            <input
              type="text"
              value={form.imei || ''}
              onChange={(e) => {
                const imVal = e.target.value.replace(/\D/g, '').slice(0, 15);
                const found = state.imeis.find((x) => x.imei === imVal);
                setForm({
                  ...form,
                  imei: imVal,
                  productName: found ? `${found.productName} (${found.variant})` : form.productName,
                  invoiceNumber: found?.invoiceNumber || form.invoiceNumber,
                });
              }}
              placeholder="15-digit IMEI"
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Device / Product Name *</label>
            <input
              type="text"
              required
              value={form.productName || ''}
              onChange={(e) => setForm({ ...form, productName: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Warranty Type</label>
            <select
              value={form.warrantyType || 'Brand Warranty'}
              onChange={(e) => setForm({ ...form, warrantyType: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option>Brand Warranty</option>
              <option>Store Warranty</option>
              <option>Paid Service</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Job Status</label>
            <select
              value={form.status || 'Received'}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {JOB_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Date Received</label>
            <input
              type="date"
              value={form.dateReceived || todayISO()}
              onChange={(e) => setForm({ ...form, dateReceived: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Expected Delivery</label>
            <input
              type="date"
              value={form.expectedDate || todayISO()}
              onChange={(e) => setForm({ ...form, expectedDate: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Reported Issue *</label>
            <textarea
              rows={2}
              required
              value={form.issue || ''}
              onChange={(e) => setForm({ ...form, issue: e.target.value })}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Technician Diagnosis / Update</label>
            <textarea
              rows={2}
              value={form.diagnosis || ''}
              onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Estimated Cost (₹)</label>
            <input
              type="number"
              min="0"
              value={form.estimatedCost ?? 0}
              onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Final Cost (₹)</label>
            <input
              type="number"
              min="0"
              value={form.finalCost ?? 0}
              onChange={(e) => setForm({ ...form, finalCost: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
