import { useCallback, useEffect, useState } from 'react';
import { Save, Download, RefreshCw, Building2, ReceiptText, Database } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { INDIAN_STATES } from '../../utils/format';
import { isValidGSTIN } from '../../utils/gst';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonBlock } from '../../components/ui/Skeleton';
import { Select } from '../../components/ui/Select';

const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AED'];
const TIMEZONE_OPTIONS = ['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore'];
const DATE_FORMAT_OPTIONS = ['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'];

function extractApiError(err, fallback = 'Operation failed.') {
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message).join(' ');
  }
  return err?.message || fallback;
}

export function SettingsPage() {
  const { hasPermission, notify, refreshDashboard } = useERP();
  const canReadTenant = hasPermission('tenant', 'read');
  const canEditTenant = hasPermission('tenant', 'update');
  const canReadSettings = hasPermission('tenant_setting', 'read');
  const canEditSettings = hasPermission('tenant_setting', 'update');
  const canEdit = canEditTenant || canEditSettings;

  const [tenantForm, setTenantForm] = useState({
    businessName: '',
    ownerName: '',
    email: '',
    phone: '',
    gstin: '',
    address: '',
    state: 'Gujarat',
    status: 'active',
  });

  const [settingForm, setSettingForm] = useState({
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    invoicePrefix: 'ST/26-27/',
    gstEnabled: true,
    invoiceTerms: '',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [tenantResult, settingResult] = await Promise.allSettled([
        canReadTenant ? api.tenant.get() : Promise.resolve(null),
        canReadSettings ? api.tenantSettings.get() : Promise.resolve(null),
      ]);

      const t = tenantResult.status === 'fulfilled' ? tenantResult.value?.data : null;
      if (t) {
        setTenantForm({
          businessName: t.businessName || '',
          ownerName: t.ownerName || '',
          email: t.email || '',
          phone: t.phone || '',
          gstin: t.gstin || '',
          address: t.address || '',
          state: t.state || 'Gujarat',
          status: t.status || 'active',
        });
      }

      const s = settingResult.status === 'fulfilled' ? settingResult.value?.data : null;
      if (s) {
        setSettingForm({
          currency: s.currency || 'INR',
          timezone: s.timezone || 'Asia/Kolkata',
          dateFormat: s.dateFormat || 'DD/MM/YYYY',
          invoicePrefix: s.invoicePrefix || 'INV',
          gstEnabled: s.gstEnabled !== false,
          invoiceTerms: s.invoiceTerms || '',
        });
      }

      const nonAuthErr = [tenantResult, settingResult].find(
        (r) => r.status === 'rejected' && r.reason?.status !== 403
      );
      if (nonAuthErr) {
        setLoadError(extractApiError(nonAuthErr.reason, 'Failed to load store settings from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [canReadTenant, canReadSettings]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!canEdit) return;

    if (canEditTenant) {
      if (!String(tenantForm.businessName || '').trim()) {
        setFormError('Business / shop name is required.');
        return;
      }
      if (!String(tenantForm.ownerName || '').trim()) {
        setFormError('Owner name is required.');
        return;
      }
      if (!String(tenantForm.email || '').trim()) {
        setFormError('Store email is required.');
        return;
      }
      if (!/^\d{10}$/.test(String(tenantForm.phone || '').trim())) {
        setFormError('Enter a valid 10-digit store phone number.');
        return;
      }
      if (!isValidGSTIN(tenantForm.gstin)) {
        setFormError('Please enter a valid 15-character Indian GSTIN.');
        return;
      }
    }
    if (canEditSettings && !String(settingForm.invoicePrefix || '').trim()) {
      setFormError('Invoice prefix is required.');
      return;
    }

    setSaving(true);
    try {
      const updates = [];
      if (canEditTenant) {
        updates.push(
          api.tenant.update({
            businessName: String(tenantForm.businessName).trim(),
            ownerName: String(tenantForm.ownerName).trim(),
            email: String(tenantForm.email).trim(),
            phone: String(tenantForm.phone).trim(),
            gstin: String(tenantForm.gstin || '').trim().toUpperCase(),
            address: String(tenantForm.address || '').trim(),
            state: tenantForm.state || '',
          })
        );
      }
      if (canEditSettings) {
        updates.push(
          api.tenantSettings.upsert({
            currency: String(settingForm.currency || 'INR').trim().toUpperCase(),
            timezone: String(settingForm.timezone || 'Asia/Kolkata').trim(),
            dateFormat: String(settingForm.dateFormat || 'DD/MM/YYYY').trim(),
            invoicePrefix: String(settingForm.invoicePrefix || 'INV').trim().toUpperCase(),
            gstEnabled: Boolean(settingForm.gstEnabled),
            invoiceTerms: String(settingForm.invoiceTerms || '').trim(),
          })
        );
      }

      await Promise.all(updates);

      notify('Store profile and settings saved.', 'success');
      await Promise.all([loadSettings(), refreshDashboard()]);
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to save store settings.'));
    } finally {
      setSaving(false);
    }
  };

  const exportConfigSnapshot = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      tenant: tenantForm,
      settings: settingForm,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarttech-store-config-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Store configuration JSON downloaded.', 'success');
  };

  const selectedStateCode =
    INDIAN_STATES.find((s) => s.name.toLowerCase() === String(tenantForm.state || '').trim().toLowerCase())?.code || '';

  return (
    <div>
      <PageHeader
        title="Settings & Administration"
        subtitle="Configure live store profile, GST registration, invoice numbering, and regional defaults in MongoDB"
        actions={
          <button
            type="button"
            onClick={loadSettings}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadSettings}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !tenantForm.businessName ? (
        <div className="space-y-5 w-full">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <SkeletonBlock className="h-5 w-48 rounded" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <SkeletonBlock className="h-5 w-44 rounded" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
            </div>
          </div>
        </div>
      ) : (
      <form onSubmit={handleSave} className="space-y-5 w-full">
        {formError && (
          <div className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            {formError}
          </div>
        )}

        {/* Business Details */}
        {canReadTenant && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4.5 h-4.5 text-[#2563EB]" />
              <h2 className="text-[15.5px] font-semibold text-slate-900">Store Profile &amp; GST Details</h2>
            </div>
            <StatusText status={tenantForm.status} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Business / Shop Name *</label>
              <input
                disabled={!canEditTenant || loading}
                type="text"
                value={tenantForm.businessName}
                onChange={(e) => setTenantForm({ ...tenantForm, businessName: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Owner Name *</label>
              <input
                disabled={!canEditTenant || loading}
                type="text"
                value={tenantForm.ownerName}
                onChange={(e) => setTenantForm({ ...tenantForm, ownerName: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                disabled={!canEditTenant || loading}
                type="text"
                value={tenantForm.gstin}
                onChange={(e) => setTenantForm({ ...tenantForm, gstin: e.target.value.toUpperCase() })}
                placeholder="24AABCS1429B1Z5"
                className="w-full h-10 px-3 text-[13.5px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Home State (for CGST/SGST vs IGST)</label>
              <Select
                disabled={!canEditTenant || loading}
                value={tenantForm.state}
                onChange={(e) => setTenantForm({ ...tenantForm, state: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.name}>
                    {s.name} ({s.code})
                  </option>
                ))}
                {!INDIAN_STATES.some((s) => s.name === tenantForm.state) && tenantForm.state && (
                  <option value={tenantForm.state}>{tenantForm.state}</option>
                )}
              </Select>
              {selectedStateCode && (
                <p className="mt-1 text-[11px] text-slate-400">GST State Code: {selectedStateCode}</p>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Store Address</label>
              <input
                disabled={!canEditTenant || loading}
                type="text"
                value={tenantForm.address}
                onChange={(e) => setTenantForm({ ...tenantForm, address: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
              <input
                disabled={!canEditTenant || loading}
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={tenantForm.phone}
                onChange={(e) => setTenantForm({ ...tenantForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                placeholder="10-digit phone number"
                className="w-full h-10 px-3 text-[13.5px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Store Email *</label>
              <input
                disabled={!canEditTenant || loading}
                type="email"
                value={tenantForm.email}
                onChange={(e) => setTenantForm({ ...tenantForm, email: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>
          {canEditTenant && !canEditSettings && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving || loading}
                className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[42px] w-full sm:w-auto text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer disabled:opacity-60 transition-colors"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Store Profile'}
              </button>
            </div>
          )}
        </section>
        )}

        {/* Regional, Invoice & Tax Configuration */}
        {canReadSettings && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ReceiptText className="w-4.5 h-4.5 text-[#2563EB]" />
            <h2 className="text-[15.5px] font-semibold text-slate-900">Invoice &amp; Tax Settings</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Invoice Prefix *</label>
              <input
                disabled={!canEditSettings || loading}
                type="text"
                value={settingForm.invoicePrefix}
                onChange={(e) => setSettingForm({ ...settingForm, invoicePrefix: e.target.value.toUpperCase() })}
                className="w-full h-10 px-3 text-[13.5px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Currency</label>
              <Select
                disabled={!canEditSettings || loading}
                value={settingForm.currency}
                onChange={(e) => setSettingForm({ ...settingForm, currency: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white"
              >
                {CURRENCY_OPTIONS.map((cur) => (
                  <option key={cur} value={cur}>{cur}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Date Format</label>
              <Select
                disabled={!canEditSettings || loading}
                value={settingForm.dateFormat}
                onChange={(e) => setSettingForm({ ...settingForm, dateFormat: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white"
              >
                {DATE_FORMAT_OPTIONS.map((df) => (
                  <option key={df} value={df}>{df}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Timezone</label>
              <Select
                disabled={!canEditSettings || loading}
                value={settingForm.timezone}
                onChange={(e) => setSettingForm({ ...settingForm, timezone: e.target.value })}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2.5 pt-1">
              <input
                id="gstEnabled"
                type="checkbox"
                disabled={!canEditSettings || loading}
                checked={Boolean(settingForm.gstEnabled)}
                onChange={(e) => setSettingForm({ ...settingForm, gstEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#2563EB] rounded border-slate-300 cursor-pointer"
              />
              <label htmlFor="gstEnabled" className="text-[13.5px] text-slate-700 cursor-pointer">
                Enable GST tax calculation on purchases and sales invoices
              </label>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Invoice Terms &amp; Conditions</label>
              <textarea
                disabled={!canEditSettings || loading}
                rows={4}
                value={settingForm.invoiceTerms}
                onChange={(e) => setSettingForm({ ...settingForm, invoiceTerms: e.target.value })}
                className="w-full px-3 py-2.5 text-[13.5px] border border-slate-300 rounded-lg disabled:bg-slate-50"
                placeholder="Warranty, return, and billing terms displayed on printed tax invoices..."
              />
            </div>
          </div>

          {canEditSettings && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving || loading}
                className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[42px] w-full sm:w-auto text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer disabled:opacity-60 transition-colors"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Store Settings'}
              </button>
            </div>
          )}
        </section>
        )}

        {/* Database & Export */}
        <section className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4.5 h-4.5 text-slate-700" />
            <h2 className="text-[15.5px] font-semibold text-slate-900">Store Configuration Export</h2>
          </div>
          <p className="text-[13px] text-slate-500">
            Store profile and settings are persisted directly in MongoDB (`Tenant` and `TenantSetting`). Download a JSON snapshot of your active store configuration below.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={exportConfigSnapshot}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <Download className="w-4 h-4" />
              Export Store Config JSON
            </button>
          </div>
        </section>
      </form>
      )}
    </div>
  );
}
