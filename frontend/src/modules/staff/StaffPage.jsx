import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { MODULES } from '../../data/seedData';
import { formatDate, formatDateTime, formatINR, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';

const ROLE_OPTIONS = ['Owner', 'Manager', 'Cashier', 'Inventory Manager'];
const MODULE_LABELS = {
  dashboard: 'Dashboard',
  master_data: 'Master Data',
  purchases: 'Purchase Management',
  inventory: 'Inventory Management',
  sales: 'Sales & Billing',
  warranty: 'Warranty & Service',
  accounts: 'Accounts & Payments',
  reports: 'Reports & Analytics',
  staff: 'User & Staff',
  settings: 'Settings & Admin',
};

export function StaffPage() {
  const {
    state,
    currentUser,
    can,
    saveRecord,
    deleteRecord,
    updateRolePermissions,
    requestConfirm,
    notify,
  } = useERP();
  const [tab, setTab] = useState('directory');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      password: 'demo',
      phone: '',
      role: 'Cashier',
      active: true,
      joinedDate: todayISO(),
      salary: 20000,
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name?.trim() || !form.email?.trim()) {
      notify('Staff name and email are required.', 'error');
      return;
    }
    saveRecord('staff', { ...form, salary: Number(form.salary) || 0 }, 'Staff Account');
    setModalOpen(false);
  };

  const toggleModuleView = (role, modKey) => {
    if (role === 'Owner') return;
    const current = state.rolePermissions?.[role]?.[modKey] || [];
    const next = current.includes('view') ? [] : ['view', ...(modKey === 'sales' ? ['create'] : [])];
    updateRolePermissions(role, modKey, next);
  };

  return (
    <div>
      <PageHeader
        title="User & Staff Management"
        subtitle="Manage store staff accounts, role-based access control (RBAC), and system activity logs"
        tabs={[
          { key: 'directory', label: 'Staff Directory', count: state.staff.length },
          { key: 'roles', label: 'Role Permissions' },
          { key: 'logs', label: 'Activity Log', count: (state.auditLogs || []).length },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          tab === 'directory' &&
          can('staff', 'create') && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Staff
            </button>
          )
        }
      />

      {tab === 'directory' && (
        <DataTable
          data={state.staff}
          searchPlaceholder="Search staff name, email, role..."
          searchKeys={['name', 'email', 'role', 'phone']}
          filters={[
            {
              key: 'role',
              label: 'Role',
              options: ROLE_OPTIONS.map((r) => ({ value: r, label: r })),
            },
          ]}
          columns={[
            {
              key: 'name',
              label: 'Staff Member',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">
                    {r.name}{' '}
                    {currentUser?.id === r.id && <span className="text-[11px] text-[#1D4ED8] font-normal">(You)</span>}
                  </div>
                  <div className="text-[11.5px] text-slate-500">{r.email}</div>
                </div>
              ),
            },
            { key: 'role', label: 'Role' },
            { key: 'phone', label: 'Phone', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'joinedDate', label: 'Joined', render: (r) => formatDate(r.joinedDate) },
            {
              key: 'salary',
              label: 'Monthly Salary',
              align: 'right',
              render: (r) => (r.salary > 0 ? formatINR(r.salary) : '—'),
            },
            {
              key: 'active',
              label: 'Access',
              render: (r) => <StatusText status={r.active ? 'active' : 'inactive'} />,
            },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1">
                  {can('staff', 'edit') && (
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {can('staff', 'delete') && r.id !== currentUser?.id && r.role !== 'Owner' && (
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirm({
                          title: `Remove ${r.name}?`,
                          message: 'This deletes the staff login account.',
                          confirmLabel: 'Delete',
                          variant: 'danger',
                          onConfirm: () => deleteRecord('staff', r.id, 'Staff Account'),
                        })
                      }
                      className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'roles' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-[14.5px] font-semibold text-slate-900">Module Access Matrix</h2>
            <p className="text-[12px] text-slate-500">Toggle module visibility per role. Owner retains full unrestricted access.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">ERP Module</th>
                  {ROLE_OPTIONS.map((role) => (
                    <th key={role} className="px-4 py-3 text-center">{role}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MODULES.map((modKey) => (
                  <tr key={modKey}>
                    <td className="px-5 py-2.5 font-medium text-slate-800">{MODULE_LABELS[modKey]}</td>
                    {ROLE_OPTIONS.map((role) => {
                      const allowed = role === 'Owner' || (state.rolePermissions?.[role]?.[modKey] || []).includes('view');
                      return (
                        <td key={role} className="px-4 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={allowed}
                            disabled={role === 'Owner' || !can('staff', 'edit')}
                            onChange={() => toggleModuleView(role, modKey)}
                            className="w-4 h-4 accent-[#1D4ED8] cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <DataTable
          data={state.auditLogs || []}
          searchPlaceholder="Search activity logs..."
          searchKeys={['user', 'action']}
          columns={[
            { key: 'timestamp', label: 'Timestamp', render: (r) => <span className="text-[12px] text-slate-500 whitespace-nowrap">{formatDateTime(r.timestamp)}</span> },
            { key: 'user', label: 'Staff', render: (r) => <span className="font-medium text-slate-900">{r.user}</span> },
            { key: 'action', label: 'Activity' },
          ]}
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Staff Account' : 'Add Staff Account'}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="stf-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Save Staff
            </button>
          </>
        }
      >
        <form id="stf-form" onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Full Name *</label>
            <input type="text" required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Email *</label>
            <input type="email" required value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Role</label>
              <select value={form.role || 'Cashier'} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full h-9 px-2 text-[13px] border border-slate-300 rounded-lg bg-white">
                {ROLE_OPTIONS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Login Password</label>
              <input type="text" value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone</label>
              <input type="text" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Salary (₹/mo)</label>
              <input type="number" min="0" value={form.salary ?? 0} onChange={(e) => setForm({ ...form, salary: e.target.value })} className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-[13px] text-slate-700 pt-1">
            <input type="checkbox" checked={Boolean(form.active)} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            Account active (allow login)
          </label>
        </form>
      </Modal>
    </div>
  );
}
