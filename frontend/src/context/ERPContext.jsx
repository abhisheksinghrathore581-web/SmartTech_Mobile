import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api, API_ORIGIN, getAuthToken, clearAuthToken } from '../services/api';
import {
  getModulePath,
  getModuleKeyFromPath,
  getIntentFromPath,
  TENANT_MODULE_ORDER,
  MODULE_ROUTES,
} from '../routes/routeConfig';
import { generateId } from '../utils/format';

const ERPContext = createContext(null);
const BACKEND_USER_STORAGE_KEY = 'smarttech_mobile_erp_backend_user_v1';

const FRONTEND_TO_BACKEND_MODULE = {
  dashboard: ['dashboard'],
  master_data: ['product', 'brand', 'category', 'customer', 'supplier'],
  purchases: ['purchase', 'purchase_return'],
  inventory: ['stock_adjustment', 'stock_movement', 'imei'],
  sales: ['sales', 'sales_return'],
  warranty: ['service_job'],
  accounts: ['payment', 'payment_allocation', 'expense'],
  reports: ['audit_log'],
  staff: ['staff', 'user', 'role', 'permission'],
  settings: ['tenant', 'tenant_setting'],
};

const FRONTEND_TO_BACKEND_ACTION = {
  view: 'read',
  create: 'create',
  edit: 'update',
  update: 'update',
  delete: 'delete',
  confirm: 'create',
  cancel: 'update',
  return: 'create',
  adjust: 'create',
  discount: 'create',
  export: 'read',
};

const STRICT_ACTION_PERMISSIONS = {
  'purchases:view': ['purchase:read', 'purchase_return:read'],
  'purchases:create': ['purchase:create'],
  'purchases:edit': ['purchase:update'],
  'purchases:update': ['purchase:update'],
  'purchases:delete': ['purchase:delete'],
  'purchases:confirm': ['purchase:create', 'purchase:update'],
  'purchases:cancel': ['purchase:update'],
  'purchases:return': ['purchase_return:create'],

  'inventory:view': ['stock_adjustment:read', 'stock_movement:read', 'imei:read'],
  'inventory:adjust': ['stock_adjustment:create'],

  'sales:view': ['sales:read', 'sales_return:read'],
  'sales:create': ['sales:create'],
  'sales:edit': ['sales:update'],
  'sales:update': ['sales:update'],
  'sales:delete': ['sales:delete'],
  'sales:confirm': ['sales:create', 'sales:update'],
  'sales:cancel': ['sales:update'],
  'sales:return': ['sales_return:create'],
  'sales:discount': ['sales:create', 'sales:update'],

  'warranty:view': ['service_job:read'],
  'warranty:create': ['service_job:create'],
  'warranty:edit': ['service_job:update'],
  'warranty:update': ['service_job:update'],
  'warranty:delete': ['service_job:delete'],

  'accounts:view': ['payment:read', 'payment_allocation:read', 'expense:read'],
  'accounts:create': ['payment:create', 'expense:create'],
  'accounts:edit': ['payment:update', 'expense:update'],
  'accounts:update': ['payment:update', 'expense:update'],
  'accounts:delete': ['expense:delete', 'payment_allocation:delete'],

  'reports:view': ['audit_log:read'],
  'reports:export': ['audit_log:read'],

  'staff:view': ['staff:read', 'user:read', 'role:read', 'permission:read'],
  'staff:create': ['staff:create'],
  'staff:edit': ['staff:update'],
  'staff:update': ['staff:update'],
  'staff:delete': ['staff:delete'],

  'settings:view': ['tenant:read', 'tenant_setting:read'],
  'settings:edit': ['tenant:update', 'tenant_setting:update'],
  'settings:update': ['tenant:update', 'tenant_setting:update'],
};

function loadStoredBackendUser() {
  try {
    const raw = localStorage.getItem(BACKEND_USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredBackendUser(user) {
  try {
    if (user) {
      localStorage.setItem(BACKEND_USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(BACKEND_USER_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function resolveDefaultTenantPath(permissions = [], roleName = '') {
  if (roleName === 'Super Admin') return '/sa/dashboard';
  if (!Array.isArray(permissions)) return '/dashboard';
  for (const moduleKey of TENANT_MODULE_ORDER) {
    const mapped = FRONTEND_TO_BACKEND_MODULE[moduleKey] || [moduleKey];
    if (mapped.some((m) => permissions.includes(`${m}:read`))) {
      return MODULE_ROUTES[moduleKey] || '/dashboard';
    }
  }
  return '/profile';
}

export function ERPProvider({ children }) {
  const routerNavigate = useNavigate();
  const location = useLocation();
  const [currentUser, setCurrentUser] = useState(() => {
    const token = getAuthToken();
    const backendUser = token ? loadStoredBackendUser() : null;
    return backendUser || null;
  });
  const [backendHealth, setBackendHealth] = useState('checking');
  const [dashboardData, setDashboardData] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState(null);
  const activeModule = useMemo(() => getModuleKeyFromPath(location.pathname), [location.pathname]);
  const [moduleSubIntent, setModuleSubIntent] = useState(() => getIntentFromPath(location.pathname));
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const state = useMemo(() => {
    const tenant = currentUser?.tenant || dashboardData?.tenant || null;
    return {
      tenant: tenant || { businessName: 'SmartTech Mobile', state: 'Gujarat' },
      settings: {
        shopName: tenant?.businessName || 'SmartTech Mobile',
        city: tenant?.state || 'Gujarat',
        state: tenant?.state || 'Gujarat',
        financialYear: '2026-27',
      },
    };
  }, [currentUser, dashboardData]);

  useEffect(() => {
    const pathIntent = getIntentFromPath(location.pathname);
    if (pathIntent) {
      setModuleSubIntent(pathIntent);
    }
  }, [location.pathname]);

  useEffect(() => {
    saveStoredBackendUser(currentUser?.backendAuthenticated ? currentUser : null);
  }, [currentUser]);

  const checkBackendHealth = useCallback(async () => {
    try {
      await api.health.check();
      setBackendHealth('online');
      return true;
    } catch {
      setBackendHealth('offline');
      return false;
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    if (!getAuthToken()) {
      setDashboardData(null);
      setDashboardError(null);
      return null;
    }

    setDashboardLoading(true);
    setDashboardError(null);
    try {
      const res = await api.dashboard.get();
      setBackendHealth('online');
      setDashboardData(res?.data || null);
      return res?.data || null;
    } catch (err) {
      if (!err.status) {
        setBackendHealth('offline');
      } else if (err.status === 401) {
        clearAuthToken();
        saveStoredBackendUser(null);
        setDashboardData(null);
      }
      setDashboardError(err.message || 'Failed to load live dashboard data.');
      return null;
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const syncUserSession = async (shouldLoadDashboard = false) => {
      const token = getAuthToken();
      if (!token) return;
      try {
        const meRes = await api.auth.getMe();
        if (!active) return;
        const profile = meRes?.data;
        if (profile) {
          const perms = profile.permissions || [];
          const mappedUser = {
            id: profile.id,
            name: profile.name || profile.staff?.name || profile.email?.split('@')[0] || 'User',
            email: profile.email,
            phone: profile.phone || profile.staff?.phone || '',
            designation: profile.designation || profile.role?.name || '',
            lastLogin: profile.lastLogin || null,
            tenant: profile.tenant || null,
            isPlatformSuperAdmin: Boolean(profile.isPlatformSuperAdmin),
            role: profile.role?.name || 'Owner',
            permissions: perms,
            active: profile.status === 'active',
            backendAuthenticated: true,
          };
          setCurrentUser(mappedUser);
          if (shouldLoadDashboard && !mappedUser.isPlatformSuperAdmin && perms.includes('dashboard:read')) {
            await refreshDashboard();
          }
        }
      } catch (err) {
        if (!active) return;
        if (err && (err.status === 401 || err.status === 403)) {
          clearAuthToken();
          saveStoredBackendUser(null);
          setCurrentUser(null);
        }
      }
    };

    (async () => {
      const healthy = await checkBackendHealth();
      if (!active) return;
      if (healthy) {
        await syncUserSession(true);
      }
    })();

    const handleWindowFocus = () => {
      syncUserSession(false);
    };
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      active = false;
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [checkBackendHealth, refreshDashboard]);

  const notify = useCallback((message, type = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const requestConfirm = useCallback(({ title, message, confirmLabel = 'Confirm', variant = 'danger', onConfirm }) => {
    setConfirmState({ title, message, confirmLabel, variant, onConfirm });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState(null);
  }, []);

  const navigate = useCallback(
    (moduleKey, intent = null) => {
      setModuleSubIntent(intent);
      const targetPath = getModulePath(moduleKey, intent);
      routerNavigate(targetPath);
    },
    [routerNavigate]
  );

  const clearIntent = useCallback(() => {
    setModuleSubIntent(null);
  }, []);

  // Exact backend resource permission helper (strict RBAC)
  const hasPermission = useCallback(
    (resource, action = 'read') => {
      if (!currentUser) return false;
      if (currentUser.role === 'Super Admin' || currentUser.isPlatformSuperAdmin) return true;
      if (currentUser.backendAuthenticated && Array.isArray(currentUser.permissions)) {
        return currentUser.permissions.includes(`${resource}:${action}`);
      }
      if (currentUser.role === 'Owner') return true;
      return false;
    },
    [currentUser]
  );

  // Module-level RBAC helper with strict resource:action overrides
  const can = useCallback(
    (moduleKey, action = 'view') => {
      if (!currentUser) return false;
      if (currentUser.role === 'Super Admin' || currentUser.isPlatformSuperAdmin) return true;
      if (currentUser.backendAuthenticated && Array.isArray(currentUser.permissions)) {
        const overridePerms = STRICT_ACTION_PERMISSIONS[`${moduleKey}:${action}`];
        if (overridePerms) {
          return overridePerms.some((perm) => currentUser.permissions.includes(perm));
        }
        const mappedModules = FRONTEND_TO_BACKEND_MODULE[moduleKey] || [moduleKey];
        const mappedAction = FRONTEND_TO_BACKEND_ACTION[action] || action;
        return mappedModules.some((m) => currentUser.permissions.includes(`${m}:${mappedAction}`));
      }
      if (currentUser.role === 'Owner') return true;
      return false;
    },
    [currentUser]
  );

  // Auth actions — strictly authenticate against backend JWT API
  const login = useCallback(
    async (email, password) => {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      try {
        const res = await api.auth.login({ email: normalizedEmail, password });
        const backendUser = res?.data?.user;
        if (backendUser) {
          const perms = backendUser.permissions || [];
          const authenticatedUser = {
            id: backendUser.id,
            name: backendUser.name || backendUser.email.split('@')[0],
            email: backendUser.email,
            phone: backendUser.phone || '',
            designation: backendUser.designation || backendUser.role?.name || '',
            lastLogin: backendUser.lastLogin || null,
            tenant: backendUser.tenant || null,
            isPlatformSuperAdmin: Boolean(backendUser.isPlatformSuperAdmin),
            role: backendUser.role?.name || 'Owner',
            permissions: perms,
            active: backendUser.status === 'active',
            backendAuthenticated: true,
          };
          setBackendHealth('online');
          setCurrentUser(authenticatedUser);
          const redirectFrom = location.state?.from?.pathname;
          const isCompatibleRedirect =
            redirectFrom &&
            redirectFrom !== '/login' &&
            (authenticatedUser.isPlatformSuperAdmin
              ? redirectFrom.startsWith('/sa')
              : !redirectFrom.startsWith('/sa'));
          const defaultHome = authenticatedUser.isPlatformSuperAdmin
            ? '/sa/dashboard'
            : resolveDefaultTenantPath(perms, authenticatedUser.role);
          const target = isCompatibleRedirect ? redirectFrom : defaultHome;
          routerNavigate(target, { replace: true });
          notify(`Signed in as ${authenticatedUser.email} (${authenticatedUser.role})`);
          if (!authenticatedUser.isPlatformSuperAdmin && perms.includes('dashboard:read')) {
            await refreshDashboard();
          }
          return { ok: true };
        }
        return { ok: false, error: 'Invalid response from authentication server.' };
      } catch (err) {
        if (!err.status) {
          setBackendHealth('offline');
          return {
            ok: false,
            error: `Cannot reach backend server at ${API_ORIGIN}. Ensure the server is online and reachable.`,
          };
        }
        return { ok: false, error: err.message || 'Invalid email or password.' };
      }
    },
    [location.state, notify, refreshDashboard, routerNavigate]
  );

  const logout = useCallback(() => {
    api.auth.logout();
    saveStoredBackendUser(null);
    setDashboardData(null);
    setDashboardError(null);
    setCurrentUser(null);
    routerNavigate('/login', { replace: true });
  }, [routerNavigate]);

  const updateProfile = useCallback(
    async (payload) => {
      try {
        const res = await api.auth.updateProfile(payload);
        const profile = res?.data;
        if (profile) {
          const updatedUser = {
            id: profile.id,
            name: profile.name || profile.staff?.name || profile.email?.split('@')[0] || 'User',
            email: profile.email,
            phone: profile.phone || profile.staff?.phone || '',
            designation: profile.designation || profile.role?.name || '',
            lastLogin: profile.lastLogin || null,
            tenant: profile.tenant || currentUser?.tenant || null,
            isPlatformSuperAdmin: Boolean(profile.isPlatformSuperAdmin),
            role: profile.role?.name || currentUser?.role || 'Owner',
            permissions: profile.permissions || currentUser?.permissions || [],
            active: profile.status === 'active',
            backendAuthenticated: true,
          };
          setCurrentUser(updatedUser);
          notify(res?.message || 'Profile updated successfully.');
          return { ok: true, data: updatedUser };
        }
        return { ok: false, error: 'Invalid response from server.' };
      } catch (err) {
        notify(err.message || 'Failed to update profile.', 'error');
        return { ok: false, error: err.message };
      }
    },
    [currentUser, notify]
  );

  const value = useMemo(
    () => ({
      state,
      currentUser,
      backendHealth,
      dashboardData,
      dashboardLoading,
      dashboardError,
      refreshDashboard,
      checkBackendHealth,
      activeModule,
      moduleSubIntent,
      toasts,
      confirmState,
      navigate,
      routerNavigate,
      clearIntent,
      can,
      hasPermission,
      login,
      logout,
      updateProfile,
      notify,
      dismissToast,
      requestConfirm,
      closeConfirm,
      defaultTenantPath: currentUser
        ? resolveDefaultTenantPath(currentUser.permissions || [], currentUser.role)
        : '/login',
    }),
    [
      state,
      currentUser,
      backendHealth,
      dashboardData,
      dashboardLoading,
      dashboardError,
      refreshDashboard,
      checkBackendHealth,
      activeModule,
      moduleSubIntent,
      toasts,
      confirmState,
      navigate,
      routerNavigate,
      clearIntent,
      can,
      hasPermission,
      login,
      logout,
      updateProfile,
      notify,
      dismissToast,
      requestConfirm,
      closeConfirm,
    ]
  );

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>;
}

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
