import { ERPProvider, useERP } from './context/ERPContext';
import { AppShell } from './components/layout/AppShell';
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

function ERPWorkspace() {
  const { currentUser, activeModule, toasts, dismissToast, confirmState, closeConfirm, can } = useERP();

  if (!currentUser) {
    return (
      <>
        <LoginScreen />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const renderModule = () => {
    if (!can(activeModule, 'view')) {
      return (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <h2 className="text-[16px] font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-[13px] text-slate-500 mt-1">
            Your role ({currentUser.role}) does not have permission to view this module.
          </p>
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <DashboardPage />;
      case 'master_data':
        return <MasterDataPage />;
      case 'purchases':
        return <PurchasesPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'sales':
        return <SalesPage />;
      case 'warranty':
        return <WarrantyPage />;
      case 'accounts':
        return <AccountsPage />;
      case 'reports':
        return <ReportsPage />;
      case 'staff':
        return <StaffPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <AppShell>{renderModule()}</AppShell>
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
