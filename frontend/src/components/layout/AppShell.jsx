import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Database,
  ShoppingBag,
  Boxes,
  ReceiptIndianRupee,
  ShieldCheck,
  Wallet,
  BarChart3,
  Users,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Plus,
  LogOut,
  ChevronDown,
  ChevronRight,
  User,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { BrandLogo } from '../ui/BrandLogo';
import { Footer } from '../ui/Footer';
import { MODULE_ROUTES } from '../../routes/routeConfig';
import { getInitials } from '../../utils/format';

export const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'overview' },
  { key: 'master_data', label: 'Master Data', icon: Database, group: 'overview' },
  { key: 'purchases', label: 'Purchase Management', icon: ShoppingBag, group: 'operations' },
  { key: 'inventory', label: 'Inventory Management', icon: Boxes, group: 'operations' },
  { key: 'sales', label: 'Sales & Billing', icon: ReceiptIndianRupee, group: 'operations' },
  { key: 'warranty', label: 'Warranty & Service', icon: ShieldCheck, group: 'operations' },
  { key: 'accounts', label: 'Accounts & Payments', icon: Wallet, group: 'finance' },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3, group: 'finance' },
  { key: 'staff', label: 'User & Staff', icon: Users, group: 'finance' },
  { key: 'settings', label: 'Settings & Admin', icon: Settings, group: 'finance' },
];

export function AppShell({ children }) {
  const { state, currentUser, dashboardData, activeModule, navigate, can, hasPermission, logout } = useERP();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const scrollContainerRef = useRef(null);

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const tenantName = currentUser?.tenant?.businessName || dashboardData?.tenant?.businessName || state.settings.shopName;
  const tenantState = currentUser?.tenant?.state || dashboardData?.tenant?.state || state.settings.city;

  const visibleNav = NAV_ITEMS.filter((item) => can(item.key, 'view'));
  const extraNavLabels = {
    profile: 'My Profile',
    forbidden: '403 Forbidden',
    sa_dashboard: 'Platform Console',
    sa_tenants: 'Platform Console',
    sa_profile: 'Platform Console',
  };
  const currentNav =
    NAV_ITEMS.find((i) => i.key === activeModule) ||
    (extraNavLabels[activeModule] ? { key: activeModule, label: extraNavLabels[activeModule] } : NAV_ITEMS[0]);

  useEffect(() => {
    if (!mobileOpen && !userMenuOpen) return;
    if (mobileOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKey = (e) => {
        if (e.key === 'Escape') {
          setMobileOpen(false);
          setUserMenuOpen(false);
        }
      };
      window.addEventListener('keydown', handleKey);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', handleKey);
      };
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen, userMenuOpen]);

  const sidebarContent = (isMobile = false) => {
    const isNarrow = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-[#0F172A] text-slate-200 select-none overflow-hidden border-r border-slate-800/80">
        {/* Brand Header */}
        <div
          className={`h-[64px] flex items-center border-b border-slate-800/90 shrink-0 ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <BrandLogo compact={isNarrow} inverse />
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="flex-1 min-h-0 flex flex-col gap-0.5 p-2.5 overflow-y-auto no-scrollbar"
        >
          {visibleNav.map((item, idx) => {
            const Icon = item.icon;
            const targetPath = MODULE_ROUTES[item.key] || '/dashboard';
            const prevGroup = idx > 0 ? visibleNav[idx - 1].group : item.group;
            const showDivider = idx > 0 && item.group !== prevGroup;

            return (
              <div key={item.key} className="flex-1 min-h-[36px] flex flex-col justify-center">
                {showDivider && <div className="my-1 border-t border-slate-800/80" aria-hidden="true" />}
                <NavLink
                  to={targetPath}
                  onClick={() => setMobileOpen(false)}
                  title={isNarrow ? item.label : undefined}
                  className={({ isActive }) =>
                    `w-full h-full min-h-[36px] flex items-center gap-3 rounded-lg text-[13.5px] font-semibold tracking-[-0.01em] transition-all duration-150 cursor-pointer ${
                      isNarrow ? 'justify-center px-2' : 'px-3.5'
                    } ${
                      isActive
                        ? 'bg-[#2563EB] text-white shadow-sm shadow-blue-950/40'
                        : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 transition-transform duration-150 ${
                          isActive ? 'text-white' : 'text-slate-400'
                        }`}
                      />
                      {!isNarrow && <span className="truncate leading-normal py-0.5">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              </div>
            );
          })}
        </nav>

        {/* Compact Store Info & Collapse Footer */}
        <div className="border-t border-slate-800/90 p-2.5 shrink-0 flex flex-col gap-1.5">
          {!isNarrow && (
            <div className="px-3 py-2 rounded-lg bg-slate-800/70 border border-slate-700/60">
              <div className="text-[12.5px] font-semibold text-white truncate">{tenantName}</div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate tabular-nums mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{tenantState} · Live DB</span>
              </div>
            </div>
          )}
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className={`w-full min-h-[38px] flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer ${
                isNarrow ? 'justify-center px-2' : ''
              }`}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isNarrow ? (
                <PanelLeftOpen className="w-[18px] h-[18px] shrink-0" />
              ) : (
                <PanelLeftClose className="w-[18px] h-[18px] shrink-0" />
              )}
              {!isNarrow && <span>Collapse sidebar</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="no-print h-dvh w-full overflow-hidden flex bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-full transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[268px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px] erp-fade-in"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[280px] max-w-[85vw] h-full z-10 shadow-2xl erp-drawer-enter">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="h-[64px] bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] -ml-1.5 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 text-[13.5px] sm:text-[14px] min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap font-medium">
                SmartTech ERP
              </span>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="font-bold text-slate-900 truncate whitespace-nowrap">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {hasPermission('sales', 'create') && (
              <button
                type="button"
                onClick={() => navigate('sales', 'new_pos')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">New Bill</span>
                <span className="sm:hidden">Bill</span>
              </button>
            )}

            {/* User Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                className="min-h-[38px] flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
              >
                <div className="w-7.5 h-7.5 rounded-md bg-[#0F172A] text-white text-[11.5px] font-bold flex items-center justify-center shrink-0">
                  {getInitials(currentUser?.name)}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <div className="text-[12.5px] font-semibold text-slate-900 whitespace-nowrap">{currentUser?.name}</div>
                  <div className="text-[11px] text-slate-500 whitespace-nowrap">{currentUser?.role}</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg shadow-slate-900/10 z-20 py-1.5 erp-modal-enter"
                  >
                    <div className="px-3.5 py-2.5 border-b border-slate-100">
                      <div className="text-[13px] font-semibold text-slate-900 truncate">
                        {currentUser?.email || currentUser?.name}
                      </div>
                      <div className="text-[11.5px] text-slate-500 mt-0.5">{currentUser?.role}</div>
                    </div>
                    <div className="py-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate('profile');
                        }}
                        className="w-full min-h-[40px] text-left px-3.5 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <User className="w-4 h-4 text-slate-400" />
                        Profile
                      </button>
                      {can('settings', 'view') && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigate('settings');
                          }}
                          className="w-full min-h-[40px] text-left px-3.5 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Settings className="w-4 h-4 text-slate-400" />
                          Settings
                        </button>
                      )}
                    </div>
                    <div className="border-t border-slate-100 pt-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          logout();
                        }}
                        className="w-full min-h-[40px] text-left px-3.5 py-2 text-[13.5px] font-medium text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Full-Width Scrollable ERP Workspace */}
        <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
            <div key={location.pathname} className="erp-page-enter">
              {children || <Outlet />}
            </div>
          </main>
        </div>

        {/* Fixed Module Footer */}
        <Footer className="shrink-0 z-20" />
      </div>
    </div>
  );
}
