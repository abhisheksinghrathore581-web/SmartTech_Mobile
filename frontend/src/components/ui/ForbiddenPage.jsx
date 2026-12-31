import { useLocation } from 'react-router-dom';
import {
  ShieldAlert,
  ArrowLeft,
  Home,
  Lock,
  LogIn,
  LogOut,
  User,
  KeyRound,
  Building2,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { BrandLogo } from './BrandLogo';
import { Footer } from './Footer';

const MODULE_LABELS = {
  dashboard: 'Dashboard',
  master_data: 'Master Data',
  purchases: 'Purchase Management',
  inventory: 'Inventory Management',
  imei: 'IMEI Serial Registry',
  sales: 'Sales & Billing',
  warranty: 'Warranty & Service',
  accounts: 'Accounts & Payments',
  reports: 'Reports & Analytics',
  staff: 'User & Staff',
  settings: 'Settings & Admin',
  sa_dashboard: 'Platform Super Admin Console',
  sa_tenants: 'Tenant Management',
  sa_profile: 'Super Admin Profile',
};

const ACTION_LABELS = {
  view: 'View access',
  read: 'Read access',
  create: 'Create access',
  edit: 'Edit access',
  update: 'Update access',
  delete: 'Delete access',
  confirm: 'Confirm access',
  return: 'Return processing access',
  adjust: 'Stock adjustment access',
  export: 'Export access',
};

/**
 * Reusable 403 Forbidden screen for unauthorized routes, missing RBAC permissions,
 * or restricted platform admin views.
 */
export function ForbiddenPage({
  moduleKey = null,
  action = 'view',
  title,
  description,
  requiredAccess,
  standalone = false,
}) {
  const { currentUser, state: erpState, dashboardData, defaultTenantPath, routerNavigate, logout } = useERP();
  const location = useLocation();

  const moduleLabel = moduleKey ? MODULE_LABELS[moduleKey] || moduleKey : null;
  const actionLabel = ACTION_LABELS[action] || `${action} access`;

  const resolvedTitle =
    title || (moduleLabel ? `Access to ${moduleLabel} is restricted` : 'Access Forbidden');

  const resolvedDescription =
    description ||
    "Your current account role doesn't have permission to view this area, or this module is disabled for your store workspace. Contact your Store Owner or Administrator if you need access.";

  const resolvedRequirement =
    requiredAccess || (moduleLabel ? `${moduleLabel} (${actionLabel})` : 'Authorized role permission');

  const tenantName = currentUser
    ? currentUser.tenant?.businessName ||
    dashboardData?.tenant?.businessName ||
    erpState?.settings?.shopName ||
    (currentUser.isPlatformSuperAdmin ? 'Platform Super Admin' : null)
    : null;

  const candidateHome = currentUser?.isPlatformSuperAdmin
    ? '/sa/dashboard'
    : defaultTenantPath && defaultTenantPath !== location.pathname
      ? defaultTenantPath
      : '/profile';

  const safeHomePath = candidateHome === location.pathname ? '/profile' : candidateHome;

  const homeButtonLabel = !currentUser
    ? 'Sign In'
    : safeHomePath === '/sa/dashboard'
      ? 'Return to Console'
      : safeHomePath === '/profile'
        ? 'Go to My Profile'
        : 'Return to Workspace';

  const handleGoBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      routerNavigate(-1);
    } else if (currentUser) {
      routerNavigate(safeHomePath, { replace: true });
    } else {
      routerNavigate('/login', { replace: true });
    }
  };

  const handleGoHome = () => {
    if (!currentUser) {
      routerNavigate('/login', { replace: true });
      return;
    }
    routerNavigate(safeHomePath, { replace: true });
  };

  const card = (
    <section
      aria-labelledby="forbidden-page-title"
      className="w-full max-w-[680px] mx-auto bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden erp-page-enter"
    >
      <div className="p-4 sm:p-6">
        {/* Status Pill & Icon Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-red-50 border border-red-200/80 text-red-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200/80 text-red-700 text-[11.5px] font-semibold font-mono tracking-tight">
                <Lock className="w-3 h-3" aria-hidden="true" />
                HTTP 403 · FORBIDDEN
              </span>
              <div className="text-[12px] text-slate-500 font-medium mt-0.5">
                Authorization check blocked access
              </div>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:flex items-center justify-center px-3 py-1 rounded-lg bg-slate-50 border border-slate-200/80 font-mono text-[18px] font-bold tracking-tight text-slate-300 select-none"
          >
            403
          </div>
        </div>

        {/* Main Heading & Description */}
        <div className="mt-4">
          <h1
            id="forbidden-page-title"
            className="text-[20px] sm:text-[23px] font-bold text-slate-900 tracking-tight leading-snug text-balance"
          >
            {resolvedTitle}
          </h1>
          <p className="mt-1.5 text-[13.5px] sm:text-[14px] text-slate-600 leading-relaxed">
            {resolvedDescription}
          </p>
        </div>

        {/* Context Metadata Panel */}
        <div className="mt-4 rounded-xl bg-slate-50/90 border border-slate-200/80 p-3 sm:p-3.5 grid grid-cols-1 min-[380px]:grid-cols-2 gap-x-4 gap-y-2.5 text-left">
          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-slate-500 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Signed-in Account</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-[13px] font-semibold text-slate-900 truncate">
                {currentUser ? currentUser.name || currentUser.email : 'Not signed in'}
              </span>
              {currentUser?.role && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
                  {currentUser.role}
                </span>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-slate-500 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Required Access</span>
            </div>
            <div className="mt-0.5 text-[12.5px] font-semibold text-slate-800 font-mono break-words">
              {resolvedRequirement}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-slate-500">Requested Route</div>
            <div className="mt-0.5 text-[12.5px] text-slate-700 font-mono break-all">
              {location.pathname || '/'}
            </div>
          </div>

          {tenantName && (
            <div className="min-w-0">
              <div className="text-[11.5px] font-medium text-slate-500 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Workspace</span>
              </div>
              <div className="mt-0.5 text-[13px] font-medium text-slate-700 truncate">
                {tenantName}
              </div>
            </div>
          )}
        </div>

        {/* Recovery Actions */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={handleGoHome}
              className="min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            >
              {currentUser ? <Home className="w-4 h-4 shrink-0" /> : <LogIn className="w-4 h-4 shrink-0" />}
              <span>{homeButtonLabel}</span>
            </button>

            <button
              type="button"
              onClick={handleGoBack}
              className="min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Go Back</span>
            </button>
          </div>

          {currentUser && (
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              {safeHomePath !== '/profile' &&
                !currentUser.isPlatformSuperAdmin &&
                location.pathname !== '/profile' && (
                  <button
                    type="button"
                    onClick={() => routerNavigate('/profile')}
                    className="min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <User className="w-4 h-4 shrink-0" />
                    <span>My Profile</span>
                  </button>
                )}

              <button
                type="button"
                onClick={logout}
                className={`min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-medium text-red-600 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap ${
                  safeHomePath === '/profile' ||
                  currentUser.isPlatformSuperAdmin ||
                  location.pathname === '/profile'
                    ? 'col-span-2 sm:col-span-1'
                    : ''
                }`}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );

  if (standalone || !currentUser) {
    return (
      <div className="min-h-dvh w-full bg-[#F8FAFC] flex flex-col justify-between px-4 py-4 sm:px-6 lg:px-8">
        <div className="max-w-[680px] w-full mx-auto flex items-center justify-between">
          <BrandLogo />
          <span className="text-[12px] font-mono font-medium text-slate-400">HTTP 403</span>
        </div>

        <main className="my-auto py-3">{card}</main>

        <Footer variant="inline" className="border-t-0 mt-0 pt-2" />
      </div>
    );
  }

  return (
    <div className="w-full sm:min-h-[calc(100dvh-168px)] flex items-center justify-center">
      {card}
    </div>
  );
}
