export const TENANT_MODULE_ORDER = [
  'dashboard',
  'master_data',
  'purchases',
  'inventory',
  'sales',
  'warranty',
  'accounts',
  'reports',
  'staff',
  'settings',
];

export const MODULE_ROUTES = {
  dashboard: '/dashboard',
  master_data: '/master-data',
  purchases: '/purchases',
  inventory: '/inventory',
  sales: '/sales',
  warranty: '/warranty',
  accounts: '/accounts',
  reports: '/reports',
  staff: '/staff',
  settings: '/settings',
  profile: '/profile',
  sa_dashboard: '/sa/dashboard',
  sa_tenants: '/sa/tenants',
  sa_profile: '/sa/profile',
};

const PATH_TO_MODULE = Object.entries(MODULE_ROUTES).reduce((acc, [key, path]) => {
  acc[path] = key;
  return acc;
}, {});

/**
 * Resolve a module key (and optional sub-intent) into a dynamic URL path.
 */
export function getModulePath(moduleKey, intent = null) {
  const basePath = MODULE_ROUTES[moduleKey] || '/dashboard';

  if (!intent) return basePath;
  if (moduleKey === 'purchases' && intent === 'new_purchase') return '/purchases/new';
  if (moduleKey === 'sales' && intent === 'new_pos') return '/sales/new';
  if (moduleKey === 'sales' && intent?.viewInvoiceId) return `/sales/${encodeURIComponent(intent.viewInvoiceId)}`;
  if (moduleKey === 'inventory' && intent === 'imei') return '/inventory/imei';
  if (moduleKey === 'reports' && intent === 'gst') return '/reports/gst';

  return basePath;
}

/**
 * Determine the active ERP module key from the current URL pathname.
 */
export function getModuleKeyFromPath(pathname = '') {
  const clean = String(pathname).toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/login') return 'dashboard';
  if (clean === '/403' || clean === '/forbidden' || clean === '/sa/403' || clean === '/sa/forbidden') {
    return 'forbidden';
  }
  if (clean === '/sa/dashboard') return 'sa_dashboard';
  if (clean === '/sa/tenants') return 'sa_tenants';
  if (clean === '/sa/profile') return 'sa_profile';
  if (clean === '/profile') return 'profile';

  const firstSegment = `/${clean.split('/').filter(Boolean)[0] || ''}`;
  if (PATH_TO_MODULE[firstSegment]) {
    return PATH_TO_MODULE[firstSegment];
  }

  // Support snake_case fallback paths (e.g., /master_data)
  const rawKey = firstSegment.slice(1);
  if (MODULE_ROUTES[rawKey]) {
    return rawKey;
  }

  return 'dashboard';
}

/**
 * Derive a moduleSubIntent from dynamic URL segments when accessed directly via URL.
 */
export function getIntentFromPath(pathname = '') {
  const segments = String(pathname).split('/').filter(Boolean);
  if (segments.length < 2) return null;

  const [section, param] = segments;
  if (section === 'purchases' && param === 'new') return 'new_purchase';
  if (section === 'sales' && param === 'new') return 'new_pos';
  if (section === 'sales' && param) return { viewInvoiceId: decodeURIComponent(param) };
  if (section === 'inventory' && param === 'imei') return 'imei';
  if (section === 'reports' && param === 'gst') return 'gst';

  return null;
}
