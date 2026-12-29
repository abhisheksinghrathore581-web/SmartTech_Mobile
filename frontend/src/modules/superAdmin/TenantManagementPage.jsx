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

export function TenantManagementPage() {
  const { notify, requestConfirm } = useERP();
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [savingCreate, setSavingCreate] = useState(false);

  const [editTenant, setEditTenant] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [modulesModal, setModulesModal] = useState(null);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [selectedPermIds, setSelectedPermIds] = useState([]);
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
    setSavingCreate(true);
    try {
      await api.sa.createTenant({
        ...createForm,
        phone: String(createForm.phone).trim(),
      });
      notify('Tenant organization created successfully.');
      setCreateOpen(false);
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
    setEditForm({
      businessName: tenant.businessName || '',
      ownerName: tenant.ownerName || '',
      email: tenant.email || '',
      phone: tenant.phone || '',
      gstin: tenant.gstin || '',
      state: tenant.state || '',
      address: tenant.address || '',
      status: tenant.status || 'active',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTenant) return;
    if (!/^\d{10}$/.test(String(editForm.phone || '').trim())) {
      notify('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      await api.sa.updateTenant(editTenant._id, {
        ...editForm,
        phone: String(editForm.phone).trim(),
      });
      notify('Tenant profile updated.');
      setEditTenant(null);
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
      const firstRole = data.roles?.[0];
      setSelectedRoleId(firstRole ? String(firstRole._id) : '');
      setSelectedPermIds(firstRole ? firstRole.permissionIds : []);
    } catch (err) {
      notify(err.message || 'Failed to load tenant modules.', 'error');
    }
  };

  const handleSelectRole = (roleId) => {
    setSelectedRoleId(roleId);
    const found = modulesModal?.roles?.find((r) => String(r._id) === roleId);
    setSelectedPermIds(found ? found.permissionIds : []);
  };

  const togglePerm = (permId) => {
    setSelectedPermIds((prev) =>
      prev.includes(permId) ? prev.filter((id) => id !== permId) : [...prev, permId]
    );
  };

  const handleSaveModules = async () => {
    if (!modulesModal || !selectedRoleId) return;
    setSavingModules(true);
    try {
      const res = await api.sa.updateTenantRolePermissions(
        modulesModal.tenant._id,
        selectedRoleId,
        selectedPermIds
      );
      setModulesModal(res?.data || modulesModal);
      notify('Role permissions updated successfully.');
    } catch (err) {
      notify(err.message || 'Failed to update permissions.', 'error');
    } finally {
      setSavingModules(false);
    }
  };

  const groupedPermissions = (modulesModal?.permissions || []).reduce((acc, perm) => {
    if (!acc[perm.module]) acc[perm.module] = [];
    acc[perm.module].push(perm);
    return acc;
  }, {});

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
          onClick={() => setCreateOpen(true)}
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
                          Admin: {tenant.ownerName} ({tenant.adminEmail})
                        </span>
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
        onClose={() => setCreateOpen(false)}
        title="Create New Tenant"
        subtitle="Provision a store tenant with default settings, roles, and optional initial Owner user."
        size="lg"
      >
        <form id="create-tenant-form" onSubmit={handleCreateTenant} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Business Name *</label>
              <input required type="text" value={createForm.businessName} onChange={(e) => setCreateForm({ ...createForm, businessName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Owner Name *</label>
              <input required type="text" value={createForm.ownerName} onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Store Email *</label>
              <input required type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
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
            <div className="text-[12.5px] font-semibold text-slate-800 mb-2">Initial Store Owner Account (Optional)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Admin Login Email</label>
                <input type="email" value={createForm.adminEmail} onChange={(e) => setCreateForm({ ...createForm, adminEmail: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Admin Password (min 6 chars)</label>
                <input type="password" value={createForm.adminPassword} onChange={(e) => setCreateForm({ ...createForm, adminPassword: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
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
        onClose={() => setEditTenant(null)}
        title="Edit Tenant Profile"
        subtitle={editTenant?.businessName}
        size="lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Business Name *</label>
              <input required type="text" value={editForm.businessName || ''} onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Owner Name *</label>
              <input required type="text" value={editForm.ownerName || ''} onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Store Email *</label>
              <input required type="email" value={editForm.email || ''} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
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
              <input type="text" value={editForm.address || ''} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setEditTenant(null)} className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={savingEdit} className="px-4 py-2 text-[13px] font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer">
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Tenant Modules / Role Permissions Modal */}
      <Modal
        open={Boolean(modulesModal)}
        onClose={() => setModulesModal(null)}
        title="Configure Tenant Modules & Permissions"
        subtitle={modulesModal?.tenant?.businessName}
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setModulesModal(null)} className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
              Close
            </button>
            <button type="button" onClick={handleSaveModules} disabled={savingModules || !selectedRoleId} className="px-4 py-2 text-[13px] font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer">
              {savingModules ? 'Saving...' : 'Save Role Permissions'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            {(modulesModal?.roles || []).map((role) => (
              <button
                key={role._id}
                type="button"
                onClick={() => handleSelectRole(String(role._id))}
                className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium cursor-pointer transition-colors ${
                  String(role._id) === selectedRoleId
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {role.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries(groupedPermissions).map(([moduleName, perms]) => (
              <div key={moduleName} className="border border-slate-200 rounded-lg p-3">
                <div className="text-[12.5px] font-semibold text-slate-900 capitalize mb-2">
                  {moduleName.replace(/_/g, ' ')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {perms.map((perm) => {
                    const checked = selectedPermIds.includes(String(perm._id));
                    return (
                      <label
                        key={perm._id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] border cursor-pointer ${
                          checked
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePerm(String(perm._id))}
                          className="sr-only"
                        />
                        <span>{perm.action}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
