import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Search, RefreshCw, Wrench, Clock, CheckCircle2, PackageCheck } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatINR, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';

const JOB_STATUS_OPTIONS = [
  { value: 'received', label: 'Received' },
  { value: 'diagnosing', label: 'Diagnosing' },
  { value: 'waiting_for_parts', label: 'Waiting Parts' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'ready', label: 'Ready' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const WARRANTY_TYPE_OPTIONS = [
  { value: 'brand_warranty', label: 'Brand Warranty' },
  { value: 'store_warranty', label: 'Store Warranty' },
  { value: 'in_warranty', label: 'In Warranty' },
  { value: 'out_of_warranty', label: 'Paid Service' },
];

const WARRANTY_TYPE_LABELS = Object.fromEntries(
  WARRANTY_TYPE_OPTIONS.map((o) => [o.value, o.label])
);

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

function splitDeviceLabel(label) {
  const raw = String(label || '').trim();
  const match = raw.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (match) {
    return { modelName: match[1].trim(), variant: match[2].trim() };
  }
  return { modelName: raw || 'General Device Service', variant: '' };
}

function normalizeServiceJob(j) {
  const prod = j.imeiId?.purchaseItemId?.productId;
  const fallbackName = prod
    ? `${prod.name}${prod.variant ? ` (${prod.variant})` : ''}`
    : j.imeiId?.imeiNumber
      ? `IMEI ${j.imeiId.imeiNumber}`
      : 'General Device Service';

  return {
    ...j,
    id: String(j._id),
    customerId: String(j.customerId?._id || j.customerId || ''),
    customerName: j.customerName || j.customerId?.name || '-',
    customerPhone: j.customerPhone || j.customerId?.phone || '',
    imeiId: j.imeiId?._id ? String(j.imeiId._id) : j.imeiId ? String(j.imeiId) : '',
    imeiNumber: j.imeiNumber || j.imeiId?.imeiNumber || '',
    productName: j.productName || fallbackName,
    assignedTo: j.assignedTo?._id ? String(j.assignedTo._id) : j.assignedTo ? String(j.assignedTo) : '',
    assignedToName: j.assignedToName || j.assignedTo?.name || '',
    expectedDateStr: j.expectedDate ? String(j.expectedDate).slice(0, 10) : '',
    estimatedCost: Number(j.estimatedCost || 0),
    finalCost: Number(j.finalCost || 0),
  };
}

function normalizeImei(im) {
  return {
    ...im,
    id: String(im._id),
    imeiNumber: im.imeiNumber || '',
    productName: im.productName || im.purchaseItemId?.productId?.name || 'Product',
    variant: im.variant || im.purchaseItemId?.productId?.variant || '',
    customerId: im.customerId ? String(im.customerId) : '',
    customerName: im.customerName || '',
  };
}

export function WarrantyPage() {
  const { hasPermission, requestConfirm, notify } = useERP();
  const canReadJobs = hasPermission('service_job', 'read');
  const canCreateJob = hasPermission('service_job', 'create');
  const canEditJob = hasPermission('service_job', 'update');
  const canDeleteJob = hasPermission('service_job', 'delete');
  const canReadImeis = hasPermission('imei', 'read');
  const canReadCustomers = hasPermission('customer', 'read');
  const canReadStaff = hasPermission('staff', 'read');
  const [jobs, setJobs] = useState([]);
  const [imeis, setImeis] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [imeiLookup, setImeiLookup] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);

  const loadWarrantyData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const results = await Promise.allSettled([
        canReadJobs ? fetchAllPages(api.serviceJobs) : Promise.resolve([]),
        canReadImeis ? fetchAllPages(api.imeis) : Promise.resolve([]),
        canReadCustomers ? fetchAllPages(api.customers) : Promise.resolve([]),
        canReadStaff ? fetchAllPages(api.staff, { isActive: true }) : Promise.resolve([]),
      ]);

      const [jobRes, imeiRes, custRes, stfRes] = results;
      const jobRows = jobRes.status === 'fulfilled' ? jobRes.value : [];
      const imeiRows = imeiRes.status === 'fulfilled' ? imeiRes.value : [];
      const custRows = custRes.status === 'fulfilled' ? custRes.value : [];
      const stfRows = stfRes.status === 'fulfilled' ? stfRes.value : [];

      setJobs(jobRows.map(normalizeServiceJob));
      setImeis(imeiRows.map(normalizeImei));
      setCustomers(custRows.map((c) => ({ ...c, id: String(c._id) })));
      setStaffList(stfRows.map((s) => ({ ...s, id: String(s._id) })));

      const nonAuthErr = results.find((r) => r.status === 'rejected' && r.reason?.status !== 403);
      if (nonAuthErr) {
        setLoadError(extractApiError(nonAuthErr.reason, 'Failed to load service jobs from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [canReadJobs, canReadImeis, canReadCustomers, canReadStaff]);

  useEffect(() => {
    loadWarrantyData();
  }, [loadWarrantyData]);

  const metrics = useMemo(() => {
    const active = jobs.filter((w) => !['delivered', 'cancelled'].includes(w.status)).length;
    const waiting = jobs.filter((w) => w.status === 'waiting_for_parts').length;
    const ready = jobs.filter((w) => w.status === 'ready').length;
    const completed = jobs.filter((w) => w.status === 'delivered').length;
    return { active, waiting, ready, completed };
  }, [jobs]);

  const evaluateLookupRecord = (rec) => {
    const today = todayISO();
    const expiryDate = rec.warrantyExpiry ? String(rec.warrantyExpiry).slice(0, 10) : '';
    const inWarranty = expiryDate ? expiryDate >= today : false;
    setLookupResult({ rec, inWarranty });
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    const q = imeiLookup.trim();
    if (!q) return;

    const cached = imeis.find((im) => im.imeiNumber === q);
    if (cached) {
      evaluateLookupRecord(cached);
      return;
    }

    setLookupLoading(true);
    try {
      const res = await api.imeis.list({ search: q, limit: 20 });
      const rows = Array.isArray(res?.data) ? res.data.map(normalizeImei) : [];
      const exact = rows.find((im) => im.imeiNumber === q) || rows[0];
      if (!exact) {
        setLookupResult({ notFound: true, query: q });
      } else {
        evaluateLookupRecord(exact);
      }
    } catch (err) {
      notify(extractApiError(err, 'IMEI lookup failed.'), 'error');
    } finally {
      setLookupLoading(false);
    }
  };

  const soldSampleImei = useMemo(() => imeis.find((i) => i.status === 'sold'), [imeis]);

  const openNewJob = (prefillImei = null, prefillInWarranty = true) => {
    setEditing(null);
    setFormError('');
    setForm({
      jobNumber: nextDocNumber('JOB/26-27/', jobs, 'jobNumber'),
      expectedDate: todayISO(),
      customerId: prefillImei?.customerId || customers[0]?.id || '',
      imeiId: prefillImei?.id || '',
      imeiInput: prefillImei?.imeiNumber || '',
      productName: prefillImei
        ? `${prefillImei.productName}${prefillImei.variant ? ` (${prefillImei.variant})` : ''}`
        : '',
      invoiceNumber: prefillImei?.invoiceNumber || '',
      warrantyType: prefillImei
        ? (prefillInWarranty ? 'brand_warranty' : 'out_of_warranty')
        : 'brand_warranty',
      issue: '',
      diagnosis: '',
      status: 'received',
      estimatedCost: 0,
      finalCost: 0,
      assignedTo: staffList[0]?.id || '',
    });
    setModalOpen(true);
  };

  const openEditJob = (job) => {
    setEditing(job);
    setFormError('');
    setForm({
      jobNumber: job.jobNumber,
      customerId: job.customerId,
      imeiId: job.imeiId || '',
      imeiInput: job.imeiNumber || '',
      productName: job.productName || '',
      warrantyType: job.warrantyType || 'out_of_warranty',
      issue: job.issue || '',
      diagnosis: job.diagnosis || '',
      status: job.status || 'received',
      estimatedCost: job.estimatedCost ?? 0,
      finalCost: job.finalCost ?? 0,
      expectedDate: job.expectedDateStr || '',
      assignedTo: job.assignedTo || '',
    });
    setModalOpen(true);
  };

  const handleImeiFieldChange = (rawVal) => {
    const cleaned = rawVal.replace(/\D/g, '').slice(0, 15);
    const matched = imeis.find((x) => x.imeiNumber === cleaned);
    setForm((prev) => ({
      ...prev,
      imeiInput: cleaned,
      imeiId: matched ? matched.id : '',
      productName: matched
        ? `${matched.productName}${matched.variant ? ` (${matched.variant})` : ''}`
        : prev.productName,
      customerId: matched?.customerId || prev.customerId,
      invoiceNumber: matched?.invoiceNumber || '',
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.customerId) {
      setFormError('Please select a customer.');
      return;
    }
    if (!String(form.jobNumber || '').trim()) {
      setFormError('Job number is required.');
      return;
    }
    if (!String(form.issue || '').trim()) {
      setFormError('Reported issue description is required.');
      return;
    }
    if (form.imeiInput && !form.imeiId) {
      const matched = imeis.find((x) => x.imeiNumber === form.imeiInput.trim());
      if (!matched) {
        setFormError('Entered IMEI was not found in store inventory. Leave IMEI blank or choose a registered IMEI.');
        return;
      }
      form.imeiId = matched.id;
    }

    const payload = {
      customerId: form.customerId,
      imeiId: form.imeiId || null,
      assignedTo: form.assignedTo || null,
      warrantyType: form.warrantyType || 'out_of_warranty',
      issue: String(form.issue).trim(),
      diagnosis: String(form.diagnosis || '').trim(),
      status: form.status || 'received',
      estimatedCost: Math.max(0, Number(form.estimatedCost) || 0),
      finalCost: Math.max(0, Number(form.finalCost) || 0),
      expectedDate: form.expectedDate ? form.expectedDate : null,
    };

    if (!editing) {
      payload.jobNumber = String(form.jobNumber).trim().toUpperCase();
    }

    setSaving(true);
    try {
      if (editing?.id) {
        await api.serviceJobs.update(editing.id, payload);
        notify(`Service job ${editing.jobNumber} updated.`, 'success');
      } else {
        await api.serviceJobs.create(payload);
        notify(`Service job ${payload.jobNumber} created.`, 'success');
      }
      setModalOpen(false);
      await loadWarrantyData();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to save service job.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteJob = (row) => {
    requestConfirm({
      title: `Delete ${row.jobNumber}?`,
      message: 'Are you sure you want to remove this service job card?',
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.serviceJobs.remove(row.id);
          notify(`Service job ${row.jobNumber} deleted.`, 'success');
          await loadWarrantyData();
        } catch (err) {
          notify(extractApiError(err, 'Failed to delete service job.'), 'error');
        }
      },
    });
  };

  return (
    <div>
      <PageHeader
        title="Warranty & Service Management"
        subtitle="Verify IMEI warranty eligibility and manage repair job cards from intake to delivery"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadWarrantyData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canCreateJob && (
              <button
                type="button"
                onClick={() => openNewJob()}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                New Service Job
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
            onClick={loadWarrantyData}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard
          label="Active Service Jobs"
          value={String(metrics.active)}
          subtext="In progress / diagnostics"
          icon={Wrench}
          tone="primary"
          loading={loading && jobs.length === 0}
        />
        <StatCard
          label="Waiting for Parts"
          value={String(metrics.waiting)}
          subtext="Pending OEM spares"
          icon={Clock}
          tone="warning"
          loading={loading && jobs.length === 0}
        />
        <StatCard
          label="Ready for Pickup"
          value={String(metrics.ready)}
          subtext="Notify customers"
          icon={CheckCircle2}
          tone="info"
          loading={loading && jobs.length === 0}
        />
        <StatCard
          label="Delivered"
          value={String(metrics.completed)}
          subtext="Closed warranty claims"
          icon={PackageCheck}
          tone="success"
          loading={loading && jobs.length === 0}
        />
      </div>

      {/* IMEI Warranty Eligibility Checker */}
      {canReadImeis && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-4 sm:p-5 mb-5">
          <form onSubmit={handleLookup} className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="text-[14px] font-semibold text-slate-900 shrink-0">IMEI Warranty Lookup</div>
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={imeiLookup}
                onChange={(e) => setImeiLookup(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="Enter 15-digit IMEI number..."
                className="w-full h-10 pl-9.5 pr-3 text-[13.5px] font-mono bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#2563EB] transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={lookupLoading}
              className="px-4 h-10 text-[13.5px] font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer shrink-0 disabled:opacity-60 transition-colors"
            >
              {lookupLoading ? 'Checking...' : 'Check Warranty'}
            </button>
            {soldSampleImei && (
              <button
                type="button"
                onClick={() => {
                  setImeiLookup(soldSampleImei.imeiNumber);
                  evaluateLookupRecord(soldSampleImei);
                }}
                className="text-[12.5px] font-medium text-[#2563EB] hover:underline cursor-pointer shrink-0 text-left sm:text-center"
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
                      {lookupResult.rec.productName} {lookupResult.rec.variant ? `(${lookupResult.rec.variant})` : ''} ·{' '}
                      <span className="font-mono text-[12px]">{lookupResult.rec.imeiNumber}</span>
                    </div>
                    <div className="text-[12px] text-slate-600">
                      Status: <StatusText status={lookupResult.rec.status} />
                      {lookupResult.rec.invoiceNumber && (
                        <>
                          {' · '}Invoice: <span className="font-mono">{lookupResult.rec.invoiceNumber}</span> · Customer:{' '}
                          {lookupResult.rec.customerName} · Sold: {formatDate(lookupResult.rec.saleDate)}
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
                  {canCreateJob && (
                    <button
                      type="button"
                      onClick={() => openNewJob(lookupResult.rec, lookupResult.inWarranty)}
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
      )}

      {/* Service Jobs Table */}
      <DataTable
        data={jobs}
        loading={loading}
        searchPlaceholder="Search job #, customer, IMEI, issue..."
        searchKeys={['jobNumber', 'customerName', 'customerPhone', 'productName', 'imeiNumber', 'issue', 'assignedToName']}
        emptyTitle={loading ? 'Loading service jobs...' : 'No service job cards yet'}
        emptyDescription={
          loading
            ? 'Fetching warranty & repair jobs from MongoDB.'
            : 'Click "+ New Service Job" or look up an IMEI above to create a job card.'
        }
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: JOB_STATUS_OPTIONS,
          },
          {
            key: 'warrantyType',
            label: 'Type',
            options: WARRANTY_TYPE_OPTIONS,
          },
        ]}
        columns={[
          {
            key: 'jobNumber',
            label: 'Job Card',
            cellClassName: 'md:whitespace-nowrap',
            render: (r) => (
              <div>
                <div className="font-mono text-[12.5px] font-semibold text-[#2563EB] md:whitespace-nowrap">{r.jobNumber}</div>
                <div className="text-[11px] text-slate-500 md:whitespace-nowrap">{formatDate(r.createdAt)}</div>
              </div>
            ),
          },
          {
            key: 'customerName',
            label: 'Customer',
            cellClassName: 'md:whitespace-nowrap',
            render: (r) => (
              <div>
                <div className="font-medium text-slate-900 md:whitespace-nowrap">{r.customerName}</div>
                <div className="text-[11px] font-mono text-slate-500 md:whitespace-nowrap">{r.customerPhone || '-'}</div>
              </div>
            ),
          },
          {
            key: 'productName',
            label: 'Device & IMEI',
            render: (r) => {
              const { modelName, variant } = splitDeviceLabel(r.productName);
              return (
                <div>
                  <div className="font-medium text-slate-900 md:whitespace-nowrap">{modelName}</div>
                  {(variant || r.imeiNumber) && (
                    <div className="text-[11px] text-slate-500 mt-0.5 md:whitespace-nowrap">
                      {variant && <span>{variant}</span>}
                      {variant && r.imeiNumber && <span className="mx-1" aria-hidden="true">·</span>}
                      {r.imeiNumber && <span className="font-mono">{r.imeiNumber}</span>}
                    </div>
                  )}
                </div>
              );
            },
          },
          {
            key: 'warrantyType',
            label: 'Type',
            cellClassName: 'md:whitespace-nowrap',
            render: (r) => (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-medium bg-slate-100 text-slate-700 whitespace-nowrap">
                {WARRANTY_TYPE_LABELS[r.warrantyType] || r.warrantyType}
              </span>
            ),
          },
          {
            key: 'issue',
            label: 'Issue',
            render: (r) => (
              <div className="max-w-[240px]">
                <div className="text-[13px] text-slate-700 leading-snug">{r.issue}</div>
                {r.assignedToName && (
                  <div className="text-[11.5px] text-slate-500 mt-0.5 md:whitespace-nowrap">Tech: {r.assignedToName}</div>
                )}
              </div>
            ),
          },
          {
            key: 'estimatedCost',
            label: 'Est. / Final',
            cellClassName: 'md:whitespace-nowrap',
            render: (r) => (
              <span className="tabular-nums text-[13px] font-medium text-slate-800 md:whitespace-nowrap">
                {r.finalCost > 0 ? formatINR(r.finalCost) : r.estimatedCost > 0 ? `Est. ${formatINR(r.estimatedCost)}` : 'Free / Warranty'}
              </span>
            ),
          },
          { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
          (canEditJob || canDeleteJob) && {
            key: 'actions',
            label: 'Actions',
            sortable: false,
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-1">
                {canEditJob && (
                  <button
                    type="button"
                    onClick={() => openEditJob(r)}
                    className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer transition-colors"
                    title="Update job"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                )}
                {canDeleteJob && (
                  <button
                    type="button"
                    onClick={() => handleDeleteJob(r)}
                    className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ),
          },
        ].filter(Boolean)}
      />

      {/* Service Job Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        title={editing ? `Update Service Job · ${editing.jobNumber}` : 'Log Warranty / Repair Job'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="war-form"
              disabled={saving}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Job Card'}
            </button>
          </>
        }
      >
        <form id="war-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {formError && (
            <div className="sm:col-span-2 text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Job Card No. *</label>
            <input
              type="text"
              required
              disabled={Boolean(editing)}
              value={form.jobNumber || ''}
              onChange={(e) => setForm({ ...form, jobNumber: e.target.value.toUpperCase() })}
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Customer *</label>
            <Select
              value={form.customerId || ''}
              onChange={(e) => setForm({ ...form, customerId: e.target.value })}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Select Customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
              ))}
            </Select>
            {customers.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-700">Create a customer first in Master Data.</p>
            )}
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Registered IMEI (Optional)</label>
            <Select
              value={form.imeiId || ''}
              onChange={(e) => {
                const chosen = imeis.find((x) => x.id === e.target.value);
                setForm({
                  ...form,
                  imeiId: e.target.value,
                  imeiInput: chosen?.imeiNumber || '',
                  productName: chosen
                    ? `${chosen.productName}${chosen.variant ? ` (${chosen.variant})` : ''}`
                    : '',
                  customerId: chosen?.customerId || form.customerId,
                });
              }}
              className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- No IMEI / Walk-in Repair --</option>
              {imeis.map((im) => (
                <option key={im.id} value={im.id}>
                  {im.imeiNumber} · {im.productName}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Or Type 15-Digit IMEI</label>
            <input
              type="text"
              value={form.imeiInput || ''}
              onChange={(e) => handleImeiFieldChange(e.target.value)}
              placeholder="15-digit IMEI"
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
          {form.productName && (
            <div className="sm:col-span-2 text-[12px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Linked Device: <strong className="text-slate-900">{form.productName}</strong>
              {form.invoiceNumber ? ` · Invoice ${form.invoiceNumber}` : ''}
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Warranty Type</label>
            <Select
              value={form.warrantyType || 'brand_warranty'}
              onChange={(e) => setForm({ ...form, warrantyType: e.target.value })}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {WARRANTY_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Job Status</label>
            <Select
              value={form.status || 'received'}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {JOB_STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Assigned Technician</label>
            <Select
              value={form.assignedTo || ''}
              onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Unassigned --</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.designation ? ` (${s.designation})` : ''}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Expected Delivery</label>
            <input
              type="date"
              value={form.expectedDate || ''}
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
              step="0.01"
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
              step="0.01"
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
