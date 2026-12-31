import axios from 'axios';

const TOKEN_STORAGE_KEY = 'smarttech_mobile_erp_token_v1';
const DEFAULT_API_BASE_URL = 'https://smarttech-mobile.onrender.com/api';

function normalizeApiBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_BASE_URL;
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

function resolveBaseUrl() {
  const configured =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    import.meta.env.VITE_API_BASE_URL;

  return normalizeApiBaseUrl(configured || DEFAULT_API_BASE_URL);
}

export const API_BASE_URL = resolveBaseUrl();
export const API_ORIGIN = API_BASE_URL.replace(/\/api$/i, '') || API_BASE_URL;

export function getAuthToken() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthToken() {
  setAuthToken(null);
}

/**
 * Shared Axios instance configured for SmartTech Mobile ERP backend REST APIs.
 */
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json'
  }
});

apiClient.interceptors.request.use(
  (config) => {
    const requestUrl = String(config.url || '');
    const token = getAuthToken();
    if (token && !requestUrl.includes('/auth/login')) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const status = error.response?.status ?? null;
    const payload = error.response?.data;
    const requestUrl = error.config?.url || '';

    if (status === 401 && !requestUrl.includes('/auth/login')) {
      clearAuthToken();
    }

    const normalizedError = new Error(
      payload?.message || error.message || 'API request failed.'
    );
    normalizedError.status = status;
    normalizedError.errors = payload?.errors || null;
    normalizedError.data = payload || null;
    normalizedError.isAxiosError = true;

    return Promise.reject(normalizedError);
  }
);

function createResourceApi(basePath, options = {}) {
  const {
    canGetById = true,
    canCreate = true,
    canUpdate = true,
    canDelete = true
  } = options;

  const resource = {
    list: (params = {}) => apiClient.get(basePath, { params })
  };

  if (canGetById) {
    resource.getById = (id) => apiClient.get(`${basePath}/${id}`);
  }
  if (canCreate) {
    resource.create = (payload) => apiClient.post(basePath, payload);
  }
  if (canUpdate) {
    resource.update = (id, payload) => apiClient.put(`${basePath}/${id}`, payload);
  }
  if (canDelete) {
    resource.remove = (id) => apiClient.delete(`${basePath}/${id}`);
  }

  return resource;
}

export const healthApi = {
  check: () => apiClient.get('/health')
};

export const dashboardApi = {
  get: () => apiClient.get('/dashboard')
};

async function authenticateAt(endpoint, credentials) {
  const res = await apiClient.post(endpoint, credentials);
  if (res?.data?.token) {
    setAuthToken(res.data.token);
  }
  return res;
}

export const authApi = {
  login: (credentials) => authenticateAt('/auth/login', credentials),
  getMe: () => apiClient.get('/auth/me'),
  updateProfile: (payload) => apiClient.put('/auth/profile', payload),
  logout: () => {
    clearAuthToken();
  }
};

export const tenantApi = {
  get: () => apiClient.get('/tenant'),
  update: (payload) => apiClient.put('/tenant', payload)
};

export const tenantSettingApi = {
  get: () => apiClient.get('/tenant-settings'),
  upsert: (payload) => apiClient.put('/tenant-settings', payload)
};

export const roleApi = {
  ...createResourceApi('/roles'),
  assignPermissions: (id, permissionIds) =>
    apiClient.put(`/roles/${id}/permissions`, { permissionIds })
};

export const permissionApi = createResourceApi('/permissions', {
  canGetById: false,
  canCreate: false,
  canUpdate: false,
  canDelete: false
});

export const userApi = createResourceApi('/users');
export const staffApi = createResourceApi('/staff');
export const brandApi = createResourceApi('/brands');
export const categoryApi = createResourceApi('/categories');
export const productApi = createResourceApi('/products');
export const customerApi = createResourceApi('/customers');
export const supplierApi = createResourceApi('/suppliers');

export const purchaseApi = {
  ...createResourceApi('/purchases', {
    canUpdate: true,
    canDelete: false
  }),
  cancel: (id) => apiClient.patch(`/purchases/${id}/cancel`)
};

export const purchaseReturnApi = createResourceApi('/purchase-returns', {
  canUpdate: false,
  canDelete: false
});

export const imeiApi = createResourceApi('/imeis', {
  canDelete: false
});

export const stockAdjustmentApi = createResourceApi('/stock-adjustments', {
  canUpdate: false,
  canDelete: false
});

export const stockMovementApi = createResourceApi('/stock-movements', {
  canGetById: false,
  canCreate: false,
  canUpdate: false,
  canDelete: false
});

export const salesApi = {
  ...createResourceApi('/sales', {
    canUpdate: true,
    canDelete: false
  }),
  cancel: (id) => apiClient.patch(`/sales/${id}/cancel`)
};

export const salesReturnApi = createResourceApi('/sales-returns', {
  canUpdate: false,
  canDelete: false
});

export const paymentApi = {
  ...createResourceApi('/payments', {
    canUpdate: false,
    canDelete: false
  }),
  cancel: (id) => apiClient.patch(`/payments/${id}/cancel`)
};

export const paymentAllocationApi = createResourceApi('/payment-allocations', {
  canGetById: false,
  canUpdate: false
});

export const expenseApi = createResourceApi('/expenses');
export const serviceJobApi = createResourceApi('/service-jobs');

export const auditLogApi = createResourceApi('/audit-logs', {
  canGetById: false,
  canCreate: false,
  canUpdate: false,
  canDelete: false
});

export const superAdminApi = {
  getOverview: () => apiClient.get('/sa/overview'),
  listTenants: (params = {}) => apiClient.get('/sa/tenants', { params }),
  createTenant: (payload) => apiClient.post('/sa/tenants', payload),
  updateTenant: (id, payload) => apiClient.put(`/sa/tenants/${id}`, payload),
  updateTenantStatus: (id, status) => apiClient.patch(`/sa/tenants/${id}/status`, { status }),
  getTenantModules: (id) => apiClient.get(`/sa/tenants/${id}/modules`),
  updateTenantModules: (tenantId, enabledModules) =>
    apiClient.put(`/sa/tenants/${tenantId}/modules`, { enabledModules }),
  updateTenantRolePermissions: (tenantId, roleId, permissionIds) =>
    apiClient.put(`/sa/tenants/${tenantId}/roles/${roleId}/permissions`, { permissionIds })
};

export const api = {
  client: apiClient,
  health: healthApi,
  dashboard: dashboardApi,
  auth: authApi,
  sa: superAdminApi,
  tenant: tenantApi,
  tenantSettings: tenantSettingApi,
  roles: roleApi,
  permissions: permissionApi,
  users: userApi,
  staff: staffApi,
  brands: brandApi,
  categories: categoryApi,
  products: productApi,
  customers: customerApi,
  suppliers: supplierApi,
  purchases: purchaseApi,
  purchaseReturns: purchaseReturnApi,
  imeis: imeiApi,
  stockAdjustments: stockAdjustmentApi,
  stockMovements: stockMovementApi,
  sales: salesApi,
  salesReturns: salesReturnApi,
  payments: paymentApi,
  paymentAllocations: paymentAllocationApi,
  expenses: expenseApi,
  serviceJobs: serviceJobApi,
  auditLogs: auditLogApi
};

export default api;
