import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatDateTime, formatINR, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';

const MODULE_GROUPS = [
  { key: 'dashboard', label: 'Dashboard', modules: ['dashboard'] },
  { key: 'master_data', label: 'Master Data', modules: ['product', 'brand', 'category', 'customer', 'supplier'] },
  { key: 'purchases', label: 'Purchase Management', modules: ['purchase', 'purchase_return'] },
  { key: 'inventory', label: 'Inventory Management', modules: ['stock_adjustment', 'stock_movement', 'imei'] },
  { key: 'sales', label: 'Sales & Billing', modules: ['sales', 'sales_return'] },
  { key: 'warranty', label: 'Warranty & Service', modules: ['service_job'] },
  { key: 'accounts', label: 'Accounts & Payments', modules: ['payment', 'payment_allocation', 'expense'] },
  { key: 'reports', label: 'Audit & Compliance Logs', modules: ['audit_log'] },
  { key: 'staff', label: 'User & Staff', modules: ['staff', 'user', 'role', 'permission'] },
  { key: 'settings', label: 'Settings & Admin', modules: ['tenant', 'tenant_setting'] },
];

function extractApiError(err, fallback = 'Operation failed.') {
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message).join(' ');
  }
  return err?.message || fallback;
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

export function StaffPage() {
  const { currentUser, can, requestConfirm, notify } = useERP();
  const [tab, setTab] = useState('directory');

  const [staffList, setStaffList] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [roles, setRoles] = useState([]);
  const [allPermissions, setAllPermissions] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState(null);

  const loadStaffModule = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [stfRows, usrRows, roleRows, permRes, logRows] = await Promise.all([
        fetchAllPages(api.staff),
        fetchAllPages(api.users).catch(() => []),
        fetchAllPages(api.roles),
        api.permissions.list(),
        fetchAllPages(api.auditLogs).catch(() => []),
      ]);

      setStaffList(stfRows);
      setUsersList(usrRows);
      setRoles(roleRows);
      setAllPermissions(Array.isArray(permRes?.data) ? permRes.data : []);
      setAuditLogs(
        logRows.map((log) => ({
          ...log,
          id: String(log._id),
          userEmail: log.userId?.email || 'System',
          timestamp: log.createdAt,
        }))
      );
    } catch (err) {
      setLoadError(extractApiError(err, 'Failed to load staff & permissions from database.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaffModule();
  }, [loadStaffModule]);

  const roleMap = useMemo(() => new Map(roles.map((r) => [String(r._id), r])), [roles]);

  // Combine Staff records with any unlinked User accounts (e.g. initial seeded Owner user)
  const directoryRows = useMemo(() => {
    const linkedUserIds = new Set();
    const rows = staffList.map((s) => {
      const userObj = s.userId && typeof s.userId === 'object' ? s.userId : null;
      const uid = userObj?._id ? String(userObj._id) : s.userId ? String(s.userId) : '';
      if (uid) linkedUserIds.add(uid);

      const resolvedRoleId = s.roleId || (userObj?.roleId?._id ? String(userObj.roleId._id) : userObj?.roleId ? String(userObj.roleId) : '');
      const roleName = s.roleName || roleMap.get(resolvedRoleId)?.name || s.designation || 'Staff';

      return {
        id: String(s._id),
        kind: 'staff',
        staffId: String(s._id),
        userId: uid || null,
        name: s.name,
        email: s.email || userObj?.email || '',
        phone: s.phone || '',
        designation: s.designation || '',
        roleId: resolvedRoleId,
        roleName,
        joinedDate: s.joiningDate ? String(s.joiningDate).slice(0, 10) : '',
        salary: Number(s.salary ?? 0),
        isActive: s.isActive !== false && userObj?.status !== 'inactive',
      };
    });

    for (const u of usersList) {
      const uid = String(u._id);
      if (linkedUserIds.has(uid)) continue;
      const rId = u.roleId?._id ? String(u.roleId._id) : u.roleId ? String(u.roleId) : '';
      const rName = u.roleId?.name || roleMap.get(rId)?.name || 'User';
      rows.push({
        id: `user_${uid}`,
        kind: 'user_only',
        staffId: null,
        userId: uid,
        name: u.email.split('@')[0],
        email: u.email,
        phone: '',
        designation: rName,
        roleId: rId,
        roleName: rName,
        joinedDate: u.createdAt ? String(u.createdAt).slice(0, 10) : '',
        salary: 0,
        isActive: u.status === 'active',
      });
    }

    return rows;
  }, [staffList, usersList, roleMap]);

  const nonOwnerDefaultRole = useMemo(
    () => roles.find((r) => r.name !== 'Owner') || roles[0],
    [roles]
  );

  const openNew = () => {
    setEditing(null);
    setShowPassword(false);
    setFormError('');
    setForm({
      name: '',
      email: '',
      password: '',
      phone: '',
      designation: nonOwnerDefaultRole?.name || 'Cashier',
      roleId: nonOwnerDefaultRole ? String(nonOwnerDefaultRole._id) : '',
      isActive: true,
      joinedDate: todayISO(),
      salary: 20000,
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setShowPassword(false);
    setFormError('');
    setForm({
      ...row,
      password: '',
      joinedDate: row.joinedDate || todayISO(),
      roleId: row.roleId || (nonOwnerDefaultRole ? String(nonOwnerDefaultRole._id) : ''),
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const name = String(form.name || '').trim();
    const phone = String(form.phone || '').trim();
    const email = String(form.email || '').trim().toLowerCase();
    const password = String(form.password || '');
    const designation = String(form.designation || roleMap.get(form.roleId)?.name || 'Staff').trim();

    if (!name) {
      setFormError('Staff name is required.');
      return;
    }
    if (!/^\d{10}$/.test(phone)) {
      setFormError('Enter a valid 10-digit phone number.');
      return;
    }
    if (!form.joinedDate) {
      setFormError('Joining date is required.');
      return;
    }
    if (!editing && email && !form.roleId) {
      setFormError('Select a role when creating a login account.');
      return;
    }
    if (!editing && email && password.length < 6) {
      setFormError('Login password must be at least 6 characters.');
      return;
    }
    if (editing && !editing.userId && email && !form.roleId) {
      setFormError('Select a role when enabling login access.');
      return;
    }
    if (editing && !editing.userId && email && password.length < 6) {
      setFormError('Password (min 6 characters) is required to create a new login.');
      return;
    }
    if (editing && password && password.length < 6) {
      setFormError('New password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    let newlyCreatedUserId = null;
    try {
      let linkedUserId = editing?.userId || null;

      if (linkedUserId) {
        const userPayload = {
          status: form.isActive ? 'active' : 'inactive',
        };
        if (form.roleId) userPayload.roleId = form.roleId;
        if (email) userPayload.email = email;
        if (password) userPayload.password = password;
        await api.users.update(linkedUserId, userPayload);
      } else if (email) {
        const userRes = await api.users.create({
          roleId: form.roleId,
          email,
          password,
          status: form.isActive ? 'active' : 'inactive',
        });
        linkedUserId = userRes?.data?._id || null;
        newlyCreatedUserId = linkedUserId;
      }

      const staffPayload = {
        userId: linkedUserId,
        name,
        phone,
        designation,
        joiningDate: form.joinedDate,
        salary: Math.max(0, Number(form.salary) || 0),
        isActive: Boolean(form.isActive),
      };

      if (editing?.staffId) {
        await api.staff.update(editing.staffId, staffPayload);
        notify('Staff account updated.', 'success');
      } else {
        await api.staff.create(staffPayload);
        notify('Staff account saved.', 'success');
      }

      setModalOpen(false);
      setShowPassword(false);
      await loadStaffModule();
    } catch (err) {
      if (newlyCreatedUserId) {
        await api.users.remove(newlyCreatedUserId).catch(() => {});
      }
      setFormError(extractApiError(err, 'Failed to save staff account.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (row) => {
    requestConfirm({
      title: `Remove ${row.name}?`,
      message: 'This deletes the staff profile and associated login account (if any). Blocked if assigned to service jobs.',
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: async () => {
        try {
          if (row.staffId) {
            await api.staff.remove(row.staffId);
          }
          if (row.userId && row.userId !== currentUser?.id && row.roleName !== 'Owner') {
            await api.users.remove(row.userId);
          }
          notify(`${row.name} removed.`, 'success');
          await loadStaffModule();
        } catch (err) {
          notify(extractApiError(err, 'Failed to delete staff account.'), 'error');
        }
      },
    });
  };

  const isModuleEnabledForRole = (role, modGroup) => {
    const perms = role.permissions || [];
    return perms.some(
      (p) => modGroup.modules.includes(p.module) && p.action === 'read'
    );
  };

  const visibleModuleGroups = useMemo(
    () => MODULE_GROUPS.filter((g) => can(g.key, 'view')),
    [can]
  );

  const toggleModuleAccess = async (role, modGroup) => {
    if (role.name === 'Owner') return;
    const currentlyEnabled = isModuleEnabledForRole(role, modGroup);
    const currentPerms = role.permissions || [];
    const groupModuleSet = new Set(modGroup.modules);

    let nextPermissionIds;
    if (currentlyEnabled) {
      nextPermissionIds = currentPerms
        .filter((p) => !groupModuleSet.has(p.module))
        .map((p) => String(p._id));
    } else {
      const existingIds = new Set(currentPerms.map((p) => String(p._id)));
      for (const perm of allPermissions) {
        if (groupModuleSet.has(perm.module)) {
          existingIds.add(String(perm._id));
        }
      }
      nextPermissionIds = Array.from(existingIds);
    }

    setUpdatingRoleId(String(role._id));
    try {
      await api.roles.assignPermissions(role._id, nextPermissionIds);
      notify(`Updated ${modGroup.label} access for ${role.name}.`, 'success');
      await loadStaffModule();
    } catch (err) {
      notify(extractApiError(err, 'Failed to update role permissions.'), 'error');
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const canCreateStaff = can('staff', 'create');
  const canEditStaff = can('staff', 'edit');
  const canDeleteStaff = can('staff', 'delete');

  return (
    <div>
      <PageHeader
        title="User & Staff Management"
        subtitle="Manage store staff accounts, role-based access control (RBAC), and system activity logs"
        tabs={[
          { key: 'directory', label: 'Staff Directory', count: directoryRows.length },
          { key: 'roles', label: 'Role Permissions', count: roles.length },
          { key: 'logs', label: 'Activity Log', count: auditLogs.length },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadStaffModule}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {tab === 'directory' && canCreateStaff && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Staff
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
            onClick={loadStaffModule}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {tab === 'directory' && (
        <DataTable
          data={directoryRows}
          loading={loading}
          searchPlaceholder="Search staff name, email, role, phone..."
          searchKeys={['name', 'email', 'roleName', 'designation', 'phone']}
          emptyTitle={loading ? 'Loading staff directory...' : 'No staff accounts found'}
          emptyDescription={loading ? 'Fetching staff and user accounts from MongoDB.' : 'Click "+ Add Staff" to create a staff member or login account.'}
          filters={[
            {
              key: 'roleName',
              label: 'Role',
              options: roles.map((r) => ({ value: r.name, label: r.name })),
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
                    {r.userId && currentUser?.id === r.userId && (
                      <span className="text-[11.5px] text-[#2563EB] font-normal">(You)</span>
                    )}
                    {r.kind === 'user_only' && (
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-normal text-slate-500">
                        Account Only
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-500">
                    {r.email || 'No login account'}
                  </div>
                </div>
              ),
            },
            {
              key: 'roleName',
              label: 'Role',
              render: (r) => (
                <div>
                  <div className="text-slate-900">{r.roleName}</div>
                  {r.designation && r.designation !== r.roleName && (
                    <div className="text-[11px] text-slate-500">{r.designation}</div>
                  )}
                </div>
              ),
            },
            { key: 'phone', label: 'Phone', cellClassName: 'font-mono text-[12.5px]', render: (r) => r.phone || '-' },
            { key: 'joinedDate', label: 'Joined', render: (r) => formatDate(r.joinedDate) },
            {
              key: 'salary',
              label: 'Monthly Salary',
              align: 'right',
              render: (r) => (r.salary > 0 ? formatINR(r.salary) : '—'),
            },
            {
              key: 'isActive',
              label: 'Access',
              render: (r) => <StatusText status={r.isActive ? 'active' : 'inactive'} />,
            },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1">
                  {canEditStaff && (
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer transition-colors"
                      title="Edit staff"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  {canDeleteStaff && r.userId !== currentUser?.id && r.roleName !== 'Owner' && (
                    <button
                      type="button"
                      onClick={() => handleDelete(r)}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                      title="Delete staff"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'roles' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/50">
            <h2 className="text-[15.5px] font-semibold text-slate-900">Module Access Matrix</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Toggle ERP module permissions per role in MongoDB (`RolePermission`). Owner retains full unrestricted access.
            </p>
          </div>
          <div className="overflow-x-auto erp-scrollbar">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3 sticky left-0 z-10 bg-slate-50 border-r border-slate-200/70">ERP Module</th>
                  {roles.map((role) => (
                    <th key={role._id} className="px-4 py-3 text-center whitespace-nowrap">
                      {role.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleModuleGroups.map((modGroup) => (
                  <tr key={modGroup.key} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 font-medium text-slate-800 sticky left-0 z-10 bg-white border-r border-slate-100 whitespace-nowrap">
                      {modGroup.label}
                    </td>
                    {roles.map((role) => {
                      const allowed = isModuleEnabledForRole(role, modGroup);
                      const disabled =
                        role.name === 'Owner' ||
                        !canEditStaff ||
                        updatingRoleId === String(role._id);
                      return (
                        <td key={role._id} className="px-4 py-2 text-center">
                          <label className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowed}
                              disabled={disabled}
                              aria-label={`${modGroup.label} permission for ${role.name}`}
                              onChange={() => toggleModuleAccess(role, modGroup)}
                              className="w-4 h-4 accent-[#2563EB] cursor-pointer disabled:cursor-not-allowed"
                            />
                          </label>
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
          data={auditLogs}
          loading={loading}
          searchPlaceholder="Search staff email, module, action, description..."
          searchKeys={['userEmail', 'module', 'action', 'description']}
          emptyTitle={loading ? 'Loading activity logs...' : 'No audit logs recorded yet'}
          emptyDescription={loading ? 'Fetching tenant audit trail from MongoDB.' : 'System actions across modules appear here.'}
          columns={[
            {
              key: 'timestamp',
              label: 'Timestamp',
              render: (r) => (
                <span className="text-[12px] text-slate-500 whitespace-nowrap">
                  {formatDateTime(r.timestamp)}
                </span>
              ),
            },
            {
              key: 'userEmail',
              label: 'Staff',
              render: (r) => <span className="font-medium text-slate-900">{r.userEmail}</span>,
            },
            {
              key: 'module',
              label: 'Module / Action',
              render: (r) => (
                <span className="font-mono text-[11.5px] text-slate-700">
                  {String(r.module || '').toUpperCase()} · {r.action}
                </span>
              ),
            },
            { key: 'description', label: 'Activity' },
          ]}
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving) {
            setModalOpen(false);
            setShowPassword(false);
          }
        }}
        title={editing ? 'Edit Staff Account' : 'Add Staff Account'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setShowPassword(false);
              }}
              disabled={saving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="stf-form"
              disabled={saving}
              className="px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Staff'}
            </button>
          </>
        }
      >
        <form id="stf-form" onSubmit={handleSubmit} className="space-y-3">
          {formError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                required
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                placeholder="9829045120"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Designation *</label>
              <input
                type="text"
                required
                value={form.designation || ''}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                placeholder="Sales Executive"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Joining Date *</label>
              <input
                type="date"
                required
                value={form.joinedDate || ''}
                onChange={(e) => setForm({ ...form, joinedDate: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Salary (₹/mo)</label>
              <input
                type="number"
                min="0"
                value={form.salary ?? 0}
                onChange={(e) => setForm({ ...form, salary: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">
                Login Email {editing?.userId ? '*' : '(Optional — leave blank if no login needed)'}
              </label>
              <input
                type="email"
                value={form.email || ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                placeholder="staff@smarttechmobile.local"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Role</label>
                <Select
                  value={form.roleId || ''}
                  onChange={(e) => {
                    const selectedRole = roleMap.get(e.target.value);
                    setForm({
                      ...form,
                      roleId: e.target.value,
                      designation: form.designation || selectedRole?.name || '',
                    });
                  }}
                  className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Role --</option>
                  {roles.map((r) => (
                    <option key={r._id} value={r._id}>{r.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">
                  {editing?.userId ? 'New Password (optional)' : 'Password (min 6 chars)'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={form.password || ''}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full h-9 pl-3 pr-10 text-[13px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                    placeholder={editing?.userId ? 'Leave blank to keep' : '••••••'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <label className="flex items-center gap-2 text-[13px] text-slate-700 pt-1">
            <input
              type="checkbox"
              checked={Boolean(form.isActive)}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            Account active (allow login)
          </label>
        </form>
      </Modal>
    </div>
  );
}
