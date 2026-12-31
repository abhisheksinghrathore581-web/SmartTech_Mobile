import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, RefreshCw, Eye, EyeOff, Shield, Users, Search, Layers, Lock } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api, API_ORIGIN } from '../../services/api';
import { formatDate, formatDateTime, formatINR, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { SkeletonBlock } from '../../components/ui/Skeleton';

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
  const { currentUser, can, hasPermission, requestConfirm, notify } = useERP();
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

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    isActive: true,
    permissionIds: [],
  });
  const [roleFormError, setRoleFormError] = useState('');
  const [savingRole, setSavingRole] = useState(false);
  const [roleSearch, setRoleSearch] = useState('');

  const canReadBackend = useCallback(
    (backendModule) => {
      if (!currentUser) return false;
      if (currentUser.role === 'Super Admin' || currentUser.isPlatformSuperAdmin) return true;
      if (currentUser.backendAuthenticated && Array.isArray(currentUser.permissions)) {
        return currentUser.permissions.includes(`${backendModule}:read`);
      }
      return true;
    },
    [currentUser]
  );

  const loadStaffModule = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [stfRows, usrRows, roleRows, permRes, logRows] = await Promise.all([
        canReadBackend('staff') ? fetchAllPages(api.staff) : Promise.resolve([]),
        canReadBackend('user') ? fetchAllPages(api.users).catch(() => []) : Promise.resolve([]),
        canReadBackend('role') ? fetchAllPages(api.roles) : Promise.resolve([]),
        canReadBackend('permission') ? api.permissions.list() : Promise.resolve({ data: [] }),
        canReadBackend('audit_log') ? fetchAllPages(api.auditLogs).catch(() => []) : Promise.resolve([]),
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
      if (!err?.status) {
        setLoadError(`Cannot reach backend server at ${API_ORIGIN}. Ensure the server is online and click Retry.`);
      } else {
        setLoadError(extractApiError(err, 'Failed to load staff & permissions from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [canReadBackend]);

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
    () =>
      roles.find((r) => r.isActive !== false && r.name !== 'Owner') ||
      roles.find((r) => r.isActive !== false) ||
      roles[0],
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
      designation: nonOwnerDefaultRole?.name || '',
      roleId: nonOwnerDefaultRole ? String(nonOwnerDefaultRole._id) : '',
      isActive: true,
      joinedDate: todayISO(),
      salary: 20000,
    });
    setModalOpen(true);
  };

  const canEditRow = useCallback(
    (row) => {
      if (!canEditStaff) return false;
      if (row?.roleName === 'Owner') {
        return Boolean(row.userId && currentUser?.id && String(row.userId) === String(currentUser.id));
      }
      return true;
    },
    [canEditStaff, currentUser?.id]
  );

  const openEdit = (row) => {
    if (!canEditRow(row)) return;
    const resolvedRoleId = row.roleId || (nonOwnerDefaultRole ? String(nonOwnerDefaultRole._id) : '');
    setEditing(row);
    setShowPassword(false);
    setFormError('');
    setForm({
      ...row,
      password: '',
      joinedDate: row.joinedDate || todayISO(),
      roleId: resolvedRoleId,
      designation: row.designation || roleMap.get(resolvedRoleId)?.name || '',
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
        if (email && editing?.roleName !== 'Owner') userPayload.email = email;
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

  const isModuleEnabledForRole = useCallback((role, modGroup) => {
    const perms = role.permissions || [];
    return perms.some(
      (p) => modGroup.modules.includes(p.module) && p.action === 'read'
    );
  }, []);

  const visibleModuleGroups = useMemo(
    () => MODULE_GROUPS.filter((g) => can(g.key, 'view')),
    [can]
  );

  const ownerAllowedPermissionIdSet = useMemo(() => {
    const ownerRole = roles.find((r) => r.name === 'Owner');
    if (!ownerRole || !Array.isArray(ownerRole.permissionIds) || ownerRole.permissionIds.length === 0) {
      return null;
    }
    return new Set(ownerRole.permissionIds.map((id) => String(id)));
  }, [roles]);

  const roleRows = useMemo(() => {
    const userCounts = new Map();
    for (const u of usersList) {
      const rId = u.roleId?._id ? String(u.roleId._id) : u.roleId ? String(u.roleId) : '';
      if (rId) {
        userCounts.set(rId, (userCounts.get(rId) || 0) + 1);
      }
    }

    return roles.map((role) => {
      const enabledModules = visibleModuleGroups
        .filter((g) => isModuleEnabledForRole(role, g))
        .map((g) => g.label);
      return {
        ...role,
        id: String(role._id),
        isActive: role.isActive !== false,
        staffCount: userCounts.get(String(role._id)) || 0,
        enabledModules,
        enabledModulesSummary: role.name === 'Owner' ? 'All enabled store modules' : enabledModules.join(', '),
      };
    });
  }, [roles, usersList, visibleModuleGroups, isModuleEnabledForRole]);

  const filteredRoleRows = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return roleRows;
    return roleRows.filter(
      (r) =>
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.description || '').toLowerCase().includes(q) ||
        String(r.enabledModulesSummary || '').toLowerCase().includes(q)
    );
  }, [roleRows, roleSearch]);

  const openNewRole = () => {
    setEditingRole(null);
    setRoleFormError('');
    setRoleForm({
      name: '',
      description: '',
      isActive: true,
      permissionIds: [],
    });
    setRoleModalOpen(true);
  };

  const openEditRole = (role) => {
    setEditingRole(role);
    setRoleFormError('');
    setRoleForm({
      name: role.name || '',
      description: role.description || '',
      isActive: role.isActive !== false,
      permissionIds: Array.isArray(role.permissionIds) ? role.permissionIds.map((id) => String(id)) : [],
    });
    setRoleModalOpen(true);
  };

  const allowedPermissions = useMemo(() => {
    return allPermissions
      .filter((perm) => !ownerAllowedPermissionIdSet || ownerAllowedPermissionIdSet.has(String(perm._id)))
      .slice()
      .sort((a, b) => {
        const modCmp = String(a.module || '').localeCompare(String(b.module || ''));
        return modCmp !== 0 ? modCmp : String(a.action || '').localeCompare(String(b.action || ''));
      });
  }, [allPermissions, ownerAllowedPermissionIdSet]);

  const groupedPermissions = useMemo(() => {
    const groups = {};
    for (const perm of allowedPermissions) {
      if (!groups[perm.module]) groups[perm.module] = [];
      groups[perm.module].push(perm);
    }
    return groups;
  }, [allowedPermissions]);

  const toggleFormPermission = (permId) => {
    setRoleForm((prev) => {
      const exists = prev.permissionIds.includes(permId);
      return {
        ...prev,
        permissionIds: exists
          ? prev.permissionIds.filter((id) => id !== permId)
          : [...prev.permissionIds, permId],
      };
    });
  };

  const selectAllFormPermissions = () => {
    setRoleForm((prev) => ({
      ...prev,
      permissionIds: allowedPermissions.map((perm) => String(perm._id)),
    }));
  };

  const clearAllFormPermissions = () => {
    setRoleForm((prev) => ({ ...prev, permissionIds: [] }));
  };

  const handleRoleSubmit = async (e) => {
    e.preventDefault();
    setRoleFormError('');

    const trimmedName = String(roleForm.name || '').trim();
    if (!trimmedName) {
      setRoleFormError('Role name is required.');
      return;
    }

    setSavingRole(true);
    try {
      const payload = {
        name: trimmedName,
        description: String(roleForm.description || '').trim(),
        isActive: Boolean(roleForm.isActive),
        permissionIds: roleForm.permissionIds,
      };

      if (editingRole?._id) {
        await api.roles.update(editingRole._id, payload);
        notify(`Role "${trimmedName}" updated.`, 'success');
      } else {
        await api.roles.create(payload);
        notify(`Role "${trimmedName}" created.`, 'success');
      }

      setRoleModalOpen(false);
      await loadStaffModule();
    } catch (err) {
      setRoleFormError(extractApiError(err, 'Failed to save role.'));
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = (role) => {
    requestConfirm({
      title: `Delete "${role.name}" role?`,
      message: 'This permanently deletes the role and its permission mappings. Roles assigned to existing users cannot be deleted.',
      confirmLabel: 'Delete Role',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.roles.remove(role._id);
          notify(`Role "${role.name}" removed.`, 'success');
          await loadStaffModule();
        } catch (err) {
          notify(extractApiError(err, 'Failed to delete role.'), 'error');
        }
      },
    });
  };

  const canReadStaff = canReadBackend('staff');
  const canReadUsers = canReadBackend('user');
  const canReadRoles = canReadBackend('role');
  const canReadAuditLogs = canReadBackend('audit_log');

  const canCreateStaff = hasPermission('staff', 'create');
  const canEditStaff = hasPermission('staff', 'update');
  const canDeleteStaff = hasPermission('staff', 'delete');
  const canCreateRole = hasPermission('role', 'create');
  const canEditRole = hasPermission('role', 'update');
  const canDeleteRole = hasPermission('role', 'delete');

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canReadStaff || canReadUsers) {
      list.push({ key: 'directory', label: 'Staff Directory', count: directoryRows.length });
    }
    if (canReadRoles) {
      list.push({ key: 'roles', label: 'Role Permissions', count: roles.length });
    }
    if (canReadAuditLogs) {
      list.push({ key: 'logs', label: 'Activity Log', count: auditLogs.length });
    }
    return list;
  }, [canReadStaff, canReadUsers, canReadRoles, canReadAuditLogs, directoryRows.length, roles.length, auditLogs.length]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === tab)) {
      setTab(visibleTabs[0].key);
    }
  }, [visibleTabs, tab]);

  return (
    <div>
      <PageHeader
        title="User & Staff Management"
        subtitle="Manage store staff accounts, role-based access control (RBAC), and system activity logs"
        tabs={visibleTabs}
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
            {tab === 'roles' && canCreateRole && (
              <button
                type="button"
                onClick={openNewRole}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                Create Role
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

      {tab === 'directory' && (canReadStaff || canReadUsers) && (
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
              render: (r) => {
                const isProtectedOwner = r.roleName === 'Owner' && (!r.userId || String(r.userId) !== String(currentUser?.id || ''));
                return (
                  <div className="inline-flex items-center gap-1">
                    {canEditRow(r) ? (
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer transition-colors"
                        title="Edit staff"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    ) : isProtectedOwner ? (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-medium whitespace-nowrap"
                        title="Tenant Admin can only be edited by himself"
                      >
                        <Lock className="w-3 h-3 shrink-0" />
                        Protected
                      </span>
                    ) : null}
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
                );
              },
            },
          ]}
        />
      )}

      {tab === 'roles' && canReadRoles && (
        <div className="space-y-4">
          {/* Search & Count Toolbar */}
          <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search roles, descriptions, modules..."
                className="w-full h-9.5 pl-9 pr-3 text-[13px] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
              />
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-2 text-[12.5px] text-slate-500">
              <span>
                Showing <span className="font-semibold text-slate-800 tabular-nums">{filteredRoleRows.length}</span> of{' '}
                <span className="font-semibold text-slate-800 tabular-nums">{roleRows.length}</span> roles
              </span>
            </div>
          </div>

          {/* Roles Card Grid */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <SkeletonBlock key={idx} className="h-52 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredRoleRows.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl px-6 py-12 text-center">
              <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <Shield className="w-5 h-5" />
              </div>
              <div className="text-[14.5px] font-semibold text-slate-900">
                {roleRows.length === 0 ? 'No roles found' : 'No roles match your search'}
              </div>
              <p className="text-[13px] text-slate-500 mt-1 max-w-md mx-auto">
                {roleRows.length === 0
                  ? 'Click "+ Create Role" to create a custom role and configure module access permissions.'
                  : 'Try clearing your search query or create a new role.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredRoleRows.map((role) => {
                const isOwner = role.name === 'Owner';
                const moduleList = role.enabledModules || [];
                const previewModules = moduleList.slice(0, 4);
                const extraModuleCount = Math.max(0, moduleList.length - previewModules.length);
                const activeModuleCount = isOwner ? visibleModuleGroups.length : moduleList.length;

                return (
                  <div
                    key={role.id}
                    className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[var(--erp-shadow-xs)] hover:border-slate-300 transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3.5">
                      {/* Card Top Row */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                              isOwner
                                ? 'bg-blue-50 text-[#2563EB] border-blue-200/80'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            <Shield className="w-4.5 h-4.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                                {role.name}
                              </h3>
                              {isOwner && (
                                <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10.5px] font-medium text-[#2563EB]">
                                  System Owner
                                </span>
                              )}
                            </div>
                            <p className="text-[12.5px] text-slate-500 mt-0.5 line-clamp-2">
                              {role.description || 'No description provided'}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          <StatusText status={role.isActive ? 'active' : 'inactive'} />
                        </div>
                      </div>

                      {/* Stats Strip */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-slate-600 pt-1">
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {role.staffCount} {role.staffCount === 1 ? 'user' : 'users'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Layers className="w-3.5 h-3.5 text-slate-400" />
                          {isOwner ? allowedPermissions.length : role.permissionIds?.length || 0} permissions · {activeModuleCount} / {visibleModuleGroups.length} modules
                        </span>
                      </div>

                      {/* Assigned Modules Badges */}
                      <div className="pt-1">
                        {isOwner ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            All enabled store modules
                          </span>
                        ) : moduleList.length === 0 ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11.5px] text-slate-400 bg-slate-50 border border-slate-200/80">
                            No module permissions assigned
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {previewModules.map((label) => (
                              <span
                                key={label}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-medium bg-blue-50 text-[#1D4ED8] border border-blue-200/80"
                              >
                                {label}
                              </span>
                            ))}
                            {extraModuleCount > 0 && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                +{extraModuleCount} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      {isOwner ? (
                        <span className="text-[12px] text-slate-400">
                          Managed by Super Admin
                        </span>
                      ) : (
                        <>
                          {canEditRole ? (
                            <button
                              type="button"
                              onClick={() => openEditRole(role)}
                              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[36px] text-[12.5px] font-medium text-[#2563EB] bg-blue-50/70 hover:bg-blue-100/80 border border-blue-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <Shield className="w-3.5 h-3.5" />
                              Edit Permission
                            </button>
                          ) : (
                            <span />
                          )}
                          {canDeleteRole && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRole(role)}
                              disabled={role.staffCount > 0}
                              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-500 disabled:hover:border-transparent"
                              title={role.staffCount > 0 ? 'Reassign users before deleting this role' : 'Delete role'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
                disabled={editing?.roleName === 'Owner'}
                readOnly={editing?.roleName === 'Owner'}
                value={form.email || ''}
                onChange={(e) => {
                  if (editing?.roleName !== 'Owner') setForm({ ...form, email: e.target.value });
                }}
                className={`w-full h-9 px-3 text-[13px] rounded-lg ${
                  editing?.roleName === 'Owner'
                    ? 'border border-slate-200 bg-slate-50 text-slate-600 cursor-not-allowed'
                    : 'border border-slate-300'
                }`}
                placeholder="staff@smarttechmobile.local"
              />
              {editing?.roleName === 'Owner' && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Read-only — tenant subscription is active on this email.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Role</label>
                <Select
                  disabled={editing?.roleName === 'Owner'}
                  value={form.roleId || ''}
                  onChange={(e) => {
                    if (editing?.roleName === 'Owner') return;
                    const nextRoleId = e.target.value;
                    const selectedRole = roleMap.get(nextRoleId);
                    setForm((prev) => ({
                      ...prev,
                      roleId: nextRoleId,
                      designation: selectedRole?.name || '',
                    }));
                  }}
                  className={`w-full h-9 px-2.5 text-[13px] rounded-lg ${
                    editing?.roleName === 'Owner'
                      ? 'border border-slate-200 bg-slate-50 text-slate-600 cursor-not-allowed'
                      : 'border border-slate-300 bg-white'
                  }`}
                >
                  <option value="">-- Select Role --</option>
                  {roles
                    .filter((r) => {
                      if (editing?.roleName === 'Owner') {
                        return r.name === 'Owner' || String(r._id) === form.roleId;
                      }
                      return r.name !== 'Owner' && (r.isActive !== false || String(r._id) === form.roleId);
                    })
                    .map((r) => (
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
          <label className={`flex items-center gap-2 text-[13px] pt-1 ${editing?.roleName === 'Owner' ? 'text-slate-500 cursor-not-allowed' : 'text-slate-700'}`}>
            <input
              type="checkbox"
              disabled={editing?.roleName === 'Owner'}
              checked={Boolean(form.isActive)}
              onChange={(e) => {
                if (editing?.roleName !== 'Owner') {
                  setForm({ ...form, isActive: e.target.checked });
                }
              }}
            />
            <span>
              Account active (allow login)
              {editing?.roleName === 'Owner' && ' — locked for Tenant Admin'}
            </span>
          </label>
        </form>
      </Modal>

      <Modal
        open={roleModalOpen}
        onClose={() => {
          if (!savingRole) setRoleModalOpen(false);
        }}
        title={editingRole ? `Edit Role: ${editingRole.name}` : 'Create New Role'}
        subtitle="Configure the role details and toggle granular CRUD permissions for each resource."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRoleModalOpen(false)}
              disabled={savingRole}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="role-form"
              disabled={savingRole}
              className="px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              {savingRole ? 'Saving...' : editingRole ? 'Save Role Permissions' : 'Create Role'}
            </button>
          </>
        }
      >
        <form id="role-form" onSubmit={handleRoleSubmit} className="space-y-4">
          {roleFormError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {roleFormError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Role Name *</label>
              <input
                type="text"
                required
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder="e.g. Store Supervisor"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                placeholder="Short summary of responsibilities"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-[13px] text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(roleForm.isActive)}
              onChange={(e) => setRoleForm({ ...roleForm, isActive: e.target.checked })}
            />
            Active role (available for staff assignment)
          </label>

          <div className="pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-[12.5px] font-semibold text-slate-900">CRUD Permissions</div>
                <div className="text-[11.5px] text-slate-500">
                  Selected: {roleForm.permissionIds.length} / {allowedPermissions.length} permissions
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllFormPermissions}
                  className="text-[12px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                >
                  Select all
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={clearAllFormPermissions}
                  className="text-[12px] font-medium text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {Object.keys(groupedPermissions).length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg px-4 py-6 text-center text-[12.5px] text-slate-500">
                No permission definitions loaded from the backend. Ensure backend is connected and click Refresh.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Object.entries(groupedPermissions).map(([moduleName, perms]) => (
                  <div key={moduleName} className="border border-slate-200 rounded-lg p-3 bg-white">
                    <div className="text-[12.5px] font-semibold text-slate-900 capitalize mb-2">
                      {moduleName.replace(/_/g, ' ')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {perms.map((perm) => {
                        const permId = String(perm._id);
                        const checked = roleForm.permissionIds.includes(permId);
                        return (
                          <button
                            key={permId}
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            onClick={() => toggleFormPermission(permId)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] border cursor-pointer transition-colors ${
                              checked
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {perm.action}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
}
