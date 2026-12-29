import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ERPProvider, useERP } from './context/ERPContext';
import { AppShell } from './components/layout/AppShell';
import { SuperAdminShell } from './components/layout/SuperAdminShell';
import { LoginScreen } from './components/auth/LoginScreen';
import { ToastContainer } from './components/ui/ToastContainer';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { MasterDataPage } from './modules/masterData/MasterDataPage';
import { PurchasesPage } from './modules/purchases/PurchasesPage';
import { InventoryPage } from './modules/inventory/InventoryPage';
import { SalesPage } from './modules/sales/SalesPage';
import { WarrantyPage } from './modules/warranty/WarrantyPage';
import { AccountsPage } from './modules/accounts/AccountsPage';
import { ReportsPage } from './modules/reports/ReportsPage';
import { StaffPage } from './modules/staff/StaffPage';
import { SettingsPage } from './modules/settings/SettingsPage';
import { ProfilePage } from './modules/profile/ProfilePage';
import { PlatformDashboardPage } from './modules/superAdmin/PlatformDashboardPage';
import { TenantManagementPage } from './modules/superAdmin/TenantManagementPage';

function ModuleRoute({ moduleKey, element }) {
  const { currentUser, can } = useERP();

  if (!can(moduleKey, 'view')) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <h2 className="text-[16px] font-semibold text-slate-900">Access Restricted</h2>
        <p className="text-[13px] text-slate-500 mt-1">
          Your role ({currentUser?.role}) does not have permission to view this module.
        </p>
      </div>
    );
  }

  return element;
}

function ProtectedShell() {
  const { currentUser } = useERP();
  const location = useLocation();

  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (currentUser.isPlatformSuperAdmin) {
    return <Navigate to="/sa/dashboard" replace />;
  }

  return <AppShell />;
}

function SuperAdminProtectedShell() {
  const { currentUser, defaultTenantPath } = useERP();
  const location = useLocation();

  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!currentUser.isPlatformSuperAdmin) {
    return <Navigate to={defaultTenantPath || '/dashboard'} replace />;
  }

  return <SuperAdminShell />;
}

function PublicLoginRoute() {
  const { currentUser, defaultTenantPath } = useERP();
  const location = useLocation();

  if (currentUser) {
    const redirectFrom = location.state?.from?.pathname;
    const isCompatibleRedirect =
      redirectFrom &&
      redirectFrom !== '/login' &&
      (currentUser.isPlatformSuperAdmin
        ? redirectFrom.startsWith('/sa')
        : !redirectFrom.startsWith('/sa'));
    const defaultHome = currentUser.isPlatformSuperAdmin ? '/sa/dashboard' : (defaultTenantPath || '/dashboard');
    const target = isCompatibleRedirect ? redirectFrom : defaultHome;
    return <Navigate to={target} replace />;
  }

  return <LoginScreen />;
}

function FallbackRedirect() {
  const { currentUser, defaultTenantPath } = useERP();
  if (!currentUser) return <Navigate to="/login" replace />;
  return <Navigate to={currentUser.isPlatformSuperAdmin ? '/sa/dashboard' : (defaultTenantPath || '/dashboard')} replace />;
}

function TenantIndexRedirect() {
  const { defaultTenantPath } = useERP();
  return <Navigate to={defaultTenantPath || '/profile'} replace />;
}

function ERPWorkspace() {
  const { toasts, dismissToast, confirmState, closeConfirm } = useERP();

  return (
    <>
      <Routes>
        <Route path="/login" element={<PublicLoginRoute />} />

        {/* Platform Super Admin Portal */}
        <Route path="/sa" element={<SuperAdminProtectedShell />}>
          <Route index element={<Navigate to="/sa/dashboard" replace />} />
          <Route path="dashboard" element={<PlatformDashboardPage />} />
          <Route path="tenants" element={<TenantManagementPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        {/* Store Tenant Workspace */}
        <Route element={<ProtectedShell />}>
          <Route index element={<TenantIndexRedirect />} />
          <Route path="/dashboard" element={<ModuleRoute moduleKey="dashboard" element={<DashboardPage />} />} />
          <Route path="/master-data" element={<ModuleRoute moduleKey="master_data" element={<MasterDataPage />} />} />
          <Route path="/purchases" element={<ModuleRoute moduleKey="purchases" element={<PurchasesPage />} />} />
          <Route path="/purchases/:action" element={<ModuleRoute moduleKey="purchases" element={<PurchasesPage />} />} />
          <Route path="/inventory" element={<ModuleRoute moduleKey="inventory" element={<InventoryPage />} />} />
          <Route path="/inventory/:tab" element={<ModuleRoute moduleKey="inventory" element={<InventoryPage />} />} />
          <Route path="/sales" element={<ModuleRoute moduleKey="sales" element={<SalesPage />} />} />
          <Route path="/sales/:param" element={<ModuleRoute moduleKey="sales" element={<SalesPage />} />} />
          <Route path="/warranty" element={<ModuleRoute moduleKey="warranty" element={<WarrantyPage />} />} />
          <Route path="/accounts" element={<ModuleRoute moduleKey="accounts" element={<AccountsPage />} />} />
          <Route path="/reports" element={<ModuleRoute moduleKey="reports" element={<ReportsPage />} />} />
          <Route path="/reports/:tab" element={<ModuleRoute moduleKey="reports" element={<ReportsPage />} />} />
          <Route path="/staff" element={<ModuleRoute moduleKey="staff" element={<StaffPage />} />} />
          <Route path="/settings" element={<ModuleRoute moduleKey="settings" element={<SettingsPage />} />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>

        <Route path="*" element={<FallbackRedirect />} />
      </Routes>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <ConfirmDialog confirmState={confirmState} onClose={closeConfirm} />
    </>
  );
}

export default function App() {
  return (
    <ERPProvider>
      <ERPWorkspace />
    </ERPProvider>
  );
}
