import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Users,
  Search,
  Plus,
  Shield,
  SquarePen,
  AlertOctagon,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api } from '../../services/api';
import { useERP } from '../../context/ERPContext';
import { Modal } from '../../components/ui/Modal';
import { SkeletonBlock } from '../../components/ui/Skeleton';
import { Select } from '../../components/ui/Select';

const EMPTY_CREATE_FORM = {
  businessName: '',
  ownerName: '',
  email: '',
  phone: '',
  gstin: '',
  state: '',
  address: '',
  adminEmail: '',
  adminPassword: '',
};

const ERP_MODULES = [
  { key: 'dashboard', name: 'Dashboard', description: 'Store KPIs, sales & purchase overview, low-stock alerts' },
  { key: 'master_data', name: 'Master Data', description: 'Brand, Category, Product, Customer, Supplier' },
  { key: 'purchases', name: 'Purchase', description: 'Purchase Bills, Purchase Items, Purchase Return' },
  { key: 'inventory', name: 'Inventory', description: 'IMEI Registry, Stock Adjustment, Stock Movement' },
  { key: 'sales', name: 'Sales', description: 'POS Counter, GST Invoices, Sales Return' },
  { key: 'warranty', name: 'Warranty & Service', description: 'IMEI Warranty Lookup, Repair Service Jobs' },
  { key: 'accounts', name: 'Accounting', description: 'Payment, Payment Allocation, Operating Expenses' },
  { key: 'reports', name: 'Reports & Analytics', description: 'Sales Register, GST Summary, P&L, Audit Log' },
  { key: 'staff', name: 'User & Staff', description: 'Staff Directory, User Accounts, Role Permissions' },
  { key: 'settings', name: 'Settings & Admin', description: 'Store Profile, GST Registration, Invoice Settings' },
];

export function TenantManagementPage() {
  const { notify, requestConfirm } = useERP();
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [savingCreate, setSavingCreate] = useState(false);

  const [editTenant, setEditTenant] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [modulesModal, setModulesModal] = useState(null);
  const [enabledModules, setEnabledModules] = useState([]);
  const [savingModules, setSavingModules] = useState(false);

  const fetchTenants = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.sa.listTenants({
        search: search.trim() || undefined,
        status: statusFilter,
      });
      setTenants(res?.data || []);
    } catch (err) {
      notify(err.message || 'Failed to load tenants.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, notify]);

  useEffect(() => {
    fetchTenants();
  }, [fetchTenants]);

  const handleCreateTenant = async (e) => {
    e.preventDefault();
    if (!/^\d{10}$/.test(String(createForm.phone || '').trim())) {
      notify('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    const adminEmailTrimmed = String(createForm.adminEmail || '').trim();
    const adminPasswordRaw = String(createForm.adminPassword || '');
    if ((adminEmailTrimmed && adminPasswordRaw.length < 6) || (!adminEmailTrimmed && adminPasswordRaw)) {
      notify('Provide both Admin Login Email and a password (min 6 chars) to create the owner login.', 'error');
      return;
    }
    setSavingCreate(true);
    try {
      await api.sa.createTenant({
        ...createForm,
        phone: String(createForm.phone).trim(),
      });
      notify('Tenant organization created successfully.');
      setCreateOpen(false);
      setShowAdminPassword(false);
      setCreateForm(EMPTY_CREATE_FORM);
      await fetchTenants();
    } catch (err) {
      notify(err.message || 'Failed to create tenant.', 'error');
    } finally {
      setSavingCreate(false);
    }
  };

  const openEditModal = (tenant) => {
    setEditTenant(tenant);
    setShowEditPassword(false);
    setEditForm({
      businessName: tenant.businessName || '',
      ownerName: tenant.ownerName || '',
      email: tenant.email || '',
      phone: tenant.phone || '',
      gstin: tenant.gstin || '',
      state: tenant.state || '',
      address: tenant.address || '',
      status: tenant.status || 'active',
      adminEmail: tenant.adminEmail || '',
      adminPassword: '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTenant) return;
    if (!/^\d{10}$/.test(String(editForm.phone || '').trim())) {
      notify('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    const adminEmailTrimmed = String(editForm.adminEmail || '').trim();
    const adminPasswordRaw = String(editForm.adminPassword || '');
    if (adminPasswordRaw && adminPasswordRaw.length < 6) {
      notify('New admin password must be at least 6 characters.', 'error');
      return;
    }
    if (!editTenant.adminEmail && adminPasswordRaw && !adminEmailTrimmed) {
      notify('Provide an Admin Login Email to create the initial owner login.', 'error');
      return;
    }
    if (!editTenant.adminEmail && adminEmailTrimmed && !adminPasswordRaw) {
      notify('Provide a password (min 6 chars) to create the initial owner login.', 'error');
      return;
    }

    setSavingEdit(true);
    try {
      const payload = {
        businessName: editForm.businessName,
        ownerName: editForm.ownerName,
        email: editForm.email,
        phone: String(editForm.phone).trim(),
        gstin: editForm.gstin,
        state: editForm.state,
        address: editForm.address,
        status: editForm.status,
      };
      if (!editTenant.adminEmail && adminEmailTrimmed) {
        payload.adminEmail = adminEmailTrimmed;
      }
      if (adminPasswordRaw) {
        payload.adminPassword = adminPasswordRaw;
      }
      await api.sa.updateTenant(editTenant._id, payload);
      notify(adminPasswordRaw ? 'Tenant profile and owner password updated.' : 'Tenant profile updated.');
      setEditTenant(null);
      setShowEditPassword(false);
      await fetchTenants();
    } catch (err) {
      notify(err.message || 'Failed to update tenant.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleSuspend = (tenant) => {
    const nextStatus = tenant.status === 'suspended' ? 'active' : 'suspended';
    requestConfirm({
      title: nextStatus === 'suspended' ? 'Suspend Tenant' : 'Activate Tenant',
      message:
        nextStatus === 'suspended'
          ? `Suspend "${tenant.businessName}"? Store users will be blocked from signing in until reactivated.`
          : `Reactivate "${tenant.businessName}" so store users can access the ERP again?`,
      confirmLabel: nextStatus === 'suspended' ? 'Suspend' : 'Activate',
      variant: nextStatus === 'suspended' ? 'danger' : 'primary',
      onConfirm: async () => {
        try {
          await api.sa.updateTenantStatus(tenant._id, nextStatus);
          notify(`Tenant ${nextStatus === 'suspended' ? 'suspended' : 'activated'}.`);
          await fetchTenants();
        } catch (err) {
          notify(err.message || 'Failed to update tenant status.', 'error');
        }
      },
    });
  };

  const openModulesModal = async (tenant) => {
    try {
      const res = await api.sa.getTenantModules(tenant._id);
      const data = res?.data;
      if (!data) return;
      setModulesModal(data);
      setEnabledModules(
        Array.isArray(data.enabledModules)
          ? data.enabledModules
          : ERP_MODULES.map((m) => m.key)
      );
    } catch (err) {
      notify(err.message || 'Failed to load tenant modules.', 'error');
    }
  };

  const toggleModule = (moduleKey) => {
    setEnabledModules((prev) =>
      prev.includes(moduleKey)
        ? prev.filter((k) => k !== moduleKey)
        : [...prev, moduleKey]
    );
  };

  const handleSaveModules = async () => {
    if (!modulesModal) return;
    setSavingModules(true);
    try {
      const res = await api.sa.updateTenantModules(
        modulesModal.tenant._id,
        enabledModules
      );
      setModulesModal(res?.data || modulesModal);
      if (Array.isArray(res?.data?.enabledModules)) {
        setEnabledModules(res.data.enabledModules);
      }
      notify('Module entitlements updated successfully.');
      setModulesModal(null);
    } catch (err) {
      notify(err.message || 'Failed to update module entitlements.', 'error');
    } finally {
      setSavingModules(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900">Tenant Management</h1>
          <p className="text-[13.5px] sm:text-[14px] text-slate-500 mt-1">
            Create tenants, supervise accounts, and configure permissions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowAdminPassword(false);
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[42px] w-full sm:w-auto text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create New Tenant
        </button>
      </div>

      {/* Main Card */}
      <section className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[var(--erp-shadow-xs)] space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4.5 h-4.5 text-[#2563EB]" />
            <h2 className="text-[16px] font-semibold text-slate-900">All Tenants</h2>
            <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-slate-100 text-slate-700 tabular-nums">
              {tenants.length}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or GSTIN..."
                className="w-full sm:w-64 h-10 pl-9.5 pr-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
              />
            </div>

            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full sm:w-auto h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg bg-white text-slate-700"
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </Select>
          </div>
        </div>

        {/* Tenants List */}
        {loading ? (
          <div className="space-y-3">
            <SkeletonBlock className="h-20 w-full rounded-xl" />
            <SkeletonBlock className="h-20 w-full rounded-xl" />
          </div>
        ) : tenants.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-slate-500 border border-dashed border-slate-200 rounded-xl">
            No tenants match the current filter.
          </div>
        ) : (
          <div className="space-y-3">
            {tenants.map((tenant) => {
              const isSuspended = tenant.status === 'suspended';
              return (
                <div
                  key={tenant._id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-semibold text-slate-900 truncate">
                        {tenant.businessName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[12px] text-slate-500">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            tenant.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : tenant.status === 'suspended'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {tenant.status.charAt(0).toUpperCase() + tenant.status.slice(1)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {tenant.userCount || 0} Users
                        </span>
                        <span>
                          Owner: {tenant.ownerName}
                        </span>
                        <span>
                          {tenant.adminEmail ? `Login: ${tenant.adminEmail}` : 'No owner login'}
                        </span>
                        {tenant.email && tenant.email !== tenant.adminEmail && (
                          <span>Store: {tenant.email}</span>
                        )}
                        {tenant.gstin && <span>GSTIN: {tenant.gstin}</span>}
                        {tenant.state && <span>State: {tenant.state}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openModulesModal(tenant)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      Modules
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(tenant)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <SquarePen className="w-3.5 h-3.5" />
                      Edit Profile
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSuspend(tenant)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border transition-colors cursor-pointer ${
                        isSuspended
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                          : 'text-rose-600 bg-white border-rose-200 hover:bg-rose-50'
                      }`}
                    >
                      <AlertOctagon className="w-3.5 h-3.5" />
                      {isSuspended ? 'Activate' : 'Suspend'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create Tenant Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setShowAdminPassword(false);
        }}
        title="Create New Tenant"
        subtitle="Provision a store tenant with default settings, roles, and optional initial Owner user."
        size="lg"
      >
        <form id="create-tenant-form" autoComplete="off" onSubmit={handleCreateTenant} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Business Name *</label>
              <input required type="text" autoComplete="off" value={createForm.businessName} onChange={(e) => setCreateForm({ ...createForm, businessName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Owner Name *</label>
              <input required type="text" autoComplete="off" value={createForm.ownerName} onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Store Email *</label>
              <input required type="email" name="tenant_store_email" autoComplete="off" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="store@example.com" className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={createForm.phone}
                onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                placeholder="10-digit phone number"
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">GSTIN</label>
              <input type="text" value={createForm.gstin} onChange={(e) => setCreateForm({ ...createForm, gstin: e.target.value.toUpperCase() })} className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">State</label>
              <input type="text" value={createForm.state} onChange={(e) => setCreateForm({ ...createForm, state: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Address</label>
              <input type="text" value={createForm.address} onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200">
            <div className="text-[12.5px] font-semibold text-slate-800 mb-2">Initial Store Owner Account (Optional — used to sign in at /login)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Admin Login Email</label>
                <input type="email" name="tenant_owner_login_email" autoComplete="off" value={createForm.adminEmail} onChange={(e) => setCreateForm({ ...createForm, adminEmail: e.target.value })} placeholder="owner.login@example.com" className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Admin Password (min 6 chars)</label>
                <div className="relative">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={createForm.adminPassword}
                    onChange={(e) => setCreateForm({ ...createForm, adminPassword: e.target.value })}
                    className="w-full h-9.5 pl-3 pr-10 text-[13px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((v) => !v)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    title={showAdminPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setShowAdminPassword(false);
              }}
              className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingCreate} className="px-4 py-2 text-[13px] font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer">
              {savingCreate ? 'Creating...' : 'Create Tenant'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Tenant Profile Modal */}
      <Modal
        open={Boolean(editTenant)}
        onClose={() => {
          setEditTenant(null);
          setShowEditPassword(false);
        }}
        title="Edit Tenant Profile"
        subtitle={editTenant?.businessName}
        size="lg"
      >
        <form autoComplete="off" onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Business Name *</label>
              <input required type="text" autoComplete="off" value={editForm.businessName || ''} onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Owner Name *</label>
              <input required type="text" autoComplete="off" value={editForm.ownerName || ''} onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Store Email *</label>
              <input required type="email" name="edit_tenant_store_email" autoComplete="off" value={editForm.email || ''} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={editForm.phone || ''}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                placeholder="10-digit phone number"
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">GSTIN</label>
              <input type="text" value={editForm.gstin || ''} onChange={(e) => setEditForm({ ...editForm, gstin: e.target.value.toUpperCase() })} className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">State</label>
              <input type="text" value={editForm.state || ''} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Status</label>
              <Select
                value={editForm.status || 'active'}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </Select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Address</label>
              <input type="text" autoComplete="off" value={editForm.address || ''} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200">
            <div className="text-[12.5px] font-semibold text-slate-800 mb-2">
              {editTenant?.adminEmail ? 'Owner Account Credentials' : 'Create Initial Owner Login (Optional)'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Admin Login Email</label>
                <input
                  disabled={Boolean(editTenant?.adminEmail)}
                  readOnly={Boolean(editTenant?.adminEmail)}
                  type="email"
                  name="edit_tenant_owner_login_email"
                  autoComplete="off"
                  value={editForm.adminEmail || ''}
                  onChange={(e) => {
                    if (!editTenant?.adminEmail) {
                      setEditForm({ ...editForm, adminEmail: e.target.value });
                    }
                  }}
                  placeholder="owner.login@example.com"
                  className={`w-full h-9.5 px-3 text-[13px] rounded-lg ${
                    editTenant?.adminEmail
                      ? 'border border-slate-200 bg-slate-50 text-slate-600 cursor-not-allowed'
                      : 'border border-slate-300'
                  }`}
                />
                {editTenant?.adminEmail && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Read-only — tenant Owner subscription email cannot be changed.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">
                  {editTenant?.adminEmail ? 'New Password (optional, min 6 chars)' : 'Admin Password (min 6 chars)'}
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={editForm.adminPassword || ''}
                    onChange={(e) => setEditForm({ ...editForm, adminPassword: e.target.value })}
                    placeholder={editTenant?.adminEmail ? 'Leave blank to keep existing' : 'Min 6 characters'}
                    className="w-full h-9.5 pl-3 pr-10 text-[13px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((v) => !v)}
                    aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                    title={showEditPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setEditTenant(null);
                setShowEditPassword(false);
              }}
              className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingEdit} className="px-4 py-2 text-[13px] font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer">
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Tenant Module Entitlements Modal */}
      <Modal
        open={Boolean(modulesModal)}
        onClose={() => {
          if (!savingModules) setModulesModal(null);
        }}
        title={
          <span className="inline-flex items-center gap-2">
            <Shield className="w-5 h-5 text-slate-700 shrink-0" />
            <span>Module Entitlements: {modulesModal?.tenant?.businessName}</span>
          </span>
        }
        subtitle="Control top-level ERP module access for this tenant organization."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModulesModal(null)}
              disabled={savingModules}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveModules}
              disabled={savingModules}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg shadow-xs cursor-pointer"
            >
              {savingModules ? 'Saving...' : 'Save Entitlements'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {ERP_MODULES.map((mod) => {
            const checked = enabledModules.includes(mod.key);
            return (
              <label
                key={mod.key}
                className={`flex items-start gap-3.5 rounded-xl border px-4 py-3.5 cursor-pointer transition-colors ${
                  checked
                    ? 'border-slate-300 bg-slate-50/90'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleModule(mod.key)}
                  className="w-4.5 h-4.5 mt-0.5 rounded accent-[#0F172A] cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[14.5px] font-semibold text-slate-900 leading-snug">
                    {mod.name}
                  </div>
                  <div className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                    {mod.description}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
