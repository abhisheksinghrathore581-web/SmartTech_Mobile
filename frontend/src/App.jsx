import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { ERPProvider, useERP } from './context/ERPContext';
import { AppShell } from './components/layout/AppShell';
import { SuperAdminShell } from './components/layout/SuperAdminShell';
import { LoginScreen } from './components/auth/LoginScreen';
import { LandingPage } from './modules/landing/LandingPage';
import { ToastContainer } from './components/ui/ToastContainer';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { ForbiddenPage } from './components/ui/ForbiddenPage';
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
  const { can } = useERP();

  if (!can(moduleKey, 'view')) {
    return <ForbiddenPage moduleKey={moduleKey} action="view" />;
  }

  return element;
}

function SubIntentRoute({ moduleKey, paramKey, matchValue, action, requiredPermission, element }) {
  const params = useParams();
  const { can, hasPermission } = useERP();

  if (!can(moduleKey, 'view')) {
    return <ForbiddenPage moduleKey={moduleKey} action="view" />;
  }

  const paramValue = String(params?.[paramKey] || '').toLowerCase();
  if (paramValue === matchValue) {
    if (requiredPermission) {
      const [resource, permAction] = requiredPermission.split(':');
      if (!hasPermission(resource, permAction)) {
        return (
          <ForbiddenPage
            moduleKey={resource === 'imei' ? 'imei' : moduleKey}
            action={permAction}
            requiredAccess={requiredPermission}
          />
        );
      }
    } else if (action && !can(moduleKey, action)) {
      return <ForbiddenPage moduleKey={moduleKey} action={action} />;
    }
  }

  return element;
}

function ForbiddenRoute() {
  const { currentUser } = useERP();

  if (!currentUser) {
    return <ForbiddenPage standalone />;
  }

  if (currentUser.isPlatformSuperAdmin) {
    return (
      <SuperAdminShell>
        <ForbiddenPage />
      </SuperAdminShell>
    );
  }

  return (
    <AppShell>
      <ForbiddenPage />
    </AppShell>
  );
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
  const { currentUser } = useERP();
  const location = useLocation();

  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!currentUser.isPlatformSuperAdmin) {
    return (
      <AppShell>
        <ForbiddenPage
          moduleKey="sa_dashboard"
          title="Platform Console Access Denied"
          description="The Super Admin portal is restricted to platform administrators. Your store account does not have permission to access platform-level management."
          requiredAccess="Platform Super Admin"
        />
      </AppShell>
    );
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
  if (!currentUser) return <Navigate to="/" replace />;
  return <Navigate to={currentUser.isPlatformSuperAdmin ? '/sa/dashboard' : (defaultTenantPath || '/dashboard')} replace />;
}

function RootRoute() {
  const { currentUser, defaultTenantPath } = useERP();
  if (!currentUser) {
    return <LandingPage />;
  }
  return <Navigate to={currentUser.isPlatformSuperAdmin ? '/sa/dashboard' : (defaultTenantPath || '/profile')} replace />;
}

function ERPWorkspace() {
  const { toasts, dismissToast, confirmState, closeConfirm } = useERP();

  return (
    <>
      <Routes>
        <Route path="/" element={<RootRoute />} />
        <Route path="/overview" element={<LandingPage />} />
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/login" element={<PublicLoginRoute />} />
        <Route path="/403" element={<ForbiddenRoute />} />
        <Route path="/forbidden" element={<ForbiddenRoute />} />

        {/* Platform Super Admin Portal */}
        <Route path="/sa" element={<SuperAdminProtectedShell />}>
          <Route index element={<Navigate to="/sa/dashboard" replace />} />
          <Route path="dashboard" element={<PlatformDashboardPage />} />
          <Route path="tenants" element={<TenantManagementPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="403" element={<ForbiddenPage />} />
          <Route path="forbidden" element={<ForbiddenPage />} />
        </Route>

        {/* Store Tenant Workspace */}
        <Route element={<ProtectedShell />}>
          <Route path="/dashboard" element={<ModuleRoute moduleKey="dashboard" element={<DashboardPage />} />} />
          <Route path="/master-data" element={<ModuleRoute moduleKey="master_data" element={<MasterDataPage />} />} />
          <Route path="/purchases" element={<ModuleRoute moduleKey="purchases" element={<PurchasesPage />} />} />
          <Route
            path="/purchases/:action"
            element={
              <SubIntentRoute
                moduleKey="purchases"
                paramKey="action"
                matchValue="new"
                action="create"
                requiredPermission="purchase:create"
                element={<PurchasesPage />}
              />
            }
          />
          <Route path="/inventory" element={<ModuleRoute moduleKey="inventory" element={<InventoryPage />} />} />
          <Route
            path="/inventory/:tab"
            element={
              <SubIntentRoute
                moduleKey="inventory"
                paramKey="tab"
                matchValue="imei"
                requiredPermission="imei:read"
                element={<InventoryPage />}
              />
            }
          />
          <Route path="/sales" element={<ModuleRoute moduleKey="sales" element={<SalesPage />} />} />
          <Route
            path="/sales/:param"
            element={
              <SubIntentRoute
                moduleKey="sales"
                paramKey="param"
                matchValue="new"
                action="create"
                requiredPermission="sales:create"
                element={<SalesPage />}
              />
            }
          />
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
