import { useState, useRef } from 'react';
import { Save, Download, Upload, RotateCcw } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { INDIAN_STATES } from '../../utils/format';
import { isValidGSTIN } from '../../utils/gst';
import { PageHeader } from '../../components/ui/PageHeader';

export function SettingsPage() {
  const { state, can, updateSettings, exportBackup, importBackup, resetDemoData, requestConfirm, notify } = useERP();
  const [form, setForm] = useState({ ...state.settings });
  const fileRef = useRef(null);
  const canEdit = can('settings', 'edit');

  const handleSave = (e) => {
    e.preventDefault();
    if (!form.shopName?.trim()) {
      notify('Shop name is required.', 'error');
      return;
    }
    if (!isValidGSTIN(form.gstin)) {
      notify('Please enter a valid 15-character Indian GSTIN.', 'error');
      return;
    }
    const st = INDIAN_STATES.find((s) => s.code === form.stateCode);
    updateSettings({
      ...form,
      gstin: String(form.gstin || '').trim().toUpperCase(),
      state: st?.name || form.state,
    });
  };

  const handleImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        importBackup(parsed);
      } catch {
        notify('Could not parse JSON backup file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div>
      <PageHeader
        title="Settings & Administration"
        subtitle="Configure shop GST details, invoice numbering, bank information, and localStorage backup/reset"
      />

      <form onSubmit={handleSave} className="space-y-5 max-w-4xl">
        {/* Business Details */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-[15px] font-semibold text-slate-900">Store Profile &amp; GST Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Shop Name *</label>
              <input disabled={!canEdit} type="text" value={form.shopName || ''} onChange={(e) => setForm({ ...form, shopName: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Financial Year</label>
              <input disabled={!canEdit} type="text" value={form.financialYear || '2026-27'} onChange={(e) => setForm({ ...form, financialYear: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">GSTIN</label>
              <input disabled={!canEdit} type="text" value={form.gstin || ''} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Home State (for CGST/SGST vs IGST)</label>
              <select disabled={!canEdit} value={form.stateCode || '08'} onChange={(e) => setForm({ ...form, stateCode: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white disabled:bg-slate-50">
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Address</label>
              <input disabled={!canEdit} type="text" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">City</label>
              <input disabled={!canEdit} type="text" value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Pincode</label>
              <input disabled={!canEdit} type="text" value={form.pincode || ''} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone</label>
              <input disabled={!canEdit} type="text" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Email</label>
              <input disabled={!canEdit} type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
          </div>
        </section>

        {/* Numbering & Bank Details */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-[15px] font-semibold text-slate-900">Invoice Numbering &amp; Bank Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Invoice Prefix</label>
              <input disabled={!canEdit} type="text" value={form.invoicePrefix || ''} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Purchase Prefix</label>
              <input disabled={!canEdit} type="text" value={form.purchasePrefix || ''} onChange={(e) => setForm({ ...form, purchasePrefix: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Service Job Prefix</label>
              <input disabled={!canEdit} type="text" value={form.jobPrefix || ''} onChange={(e) => setForm({ ...form, jobPrefix: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Bank Name</label>
              <input disabled={!canEdit} type="text" value={form.bankName || ''} onChange={(e) => setForm({ ...form, bankName: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Account Number</label>
              <input disabled={!canEdit} type="text" value={form.accountNumber || ''} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">IFSC Code</label>
              <input disabled={!canEdit} type="text" value={form.ifscCode || ''} onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[12px] font-medium text-slate-700 mb-1">UPI ID (Printed on Invoice)</label>
              <input disabled={!canEdit} type="text" value={form.upiId || ''} onChange={(e) => setForm({ ...form, upiId: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Invoice Terms &amp; Conditions</label>
              <textarea disabled={!canEdit} rows={4} value={form.terms || ''} onChange={(e) => setForm({ ...form, terms: e.target.value })} className="w-full px-3 py-2 text-[13px] border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
          </div>

          {canEdit && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Store Settings
              </button>
            </div>
          )}
        </section>

        {/* Data Management */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-slate-900">Data Backup &amp; Demo Reset</h2>
          <p className="text-[12.5px] text-slate-500">
            All records persist in browser localStorage via a modular storage adapter ready for Node.js, Express, and MongoDB integration.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={exportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export JSON Backup
            </button>

            <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleImport} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Import JSON Backup
            </button>

            <button
              type="button"
              onClick={() =>
                requestConfirm({
                  title: 'Reset all demo data?',
                  message: 'This restores SmartTech Mobile Store FY 2026-27 sample data and clears custom entries.',
                  confirmLabel: 'Reset Data',
                  variant: 'danger',
                  onConfirm: resetDemoData,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Demo Data
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
