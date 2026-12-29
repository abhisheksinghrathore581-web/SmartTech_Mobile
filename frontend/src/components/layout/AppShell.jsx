import { useState } from 'react';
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
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { BrandLogo } from '../ui/BrandLogo';
import { getInitials } from '../../utils/format';

export const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'master_data', label: 'Master Data', icon: Database },
  { key: 'purchases', label: 'Purchase Management', icon: ShoppingBag },
  { key: 'inventory', label: 'Inventory Management', icon: Boxes },
  { key: 'sales', label: 'Sales & Billing', icon: ReceiptIndianRupee },
  { key: 'warranty', label: 'Warranty & Service', icon: ShieldCheck },
  { key: 'accounts', label: 'Accounts & Payments', icon: Wallet },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { key: 'staff', label: 'User & Staff', icon: Users },
  { key: 'settings', label: 'Settings & Admin', icon: Settings },
];

export function AppShell({ children }) {
  const { state, currentUser, activeModule, navigate, can, loginAsUser, logout } = useERP();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => can(item.key, 'view'));
  const currentNav = NAV_ITEMS.find((i) => i.key === activeModule) || NAV_ITEMS[0];

  const handleSelectNav = (key) => {
    navigate(key);
    setMobileOpen(false);
  };

  const sidebarContent = (isMobile = false) => {
    const isNarrow = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-[#0F172A] text-slate-200 select-none">
        {/* Brand Header */}
        <div
          className={`h-[56px] flex items-center border-b border-slate-800 shrink-0 ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <BrandLogo compact={isNarrow} inverse />
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* All 10 Modules — Fill 100% of Sidebar Height Evenly with Larger Typography */}
        <nav className="flex-1 flex flex-col gap-1 p-2.5 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectNav(item.key)}
                title={isNarrow ? item.label : undefined}
                className={`w-full flex-1 min-h-[44px] flex items-center gap-3 rounded-lg text-[15px] font-semibold tracking-[-0.01em] transition-colors cursor-pointer ${
                  isNarrow ? 'justify-center px-2' : 'px-3.5'
                } ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-slate-200 hover:bg-slate-800/90 hover:text-white'
                }`}
              >
                <Icon className={`w-[20px] h-[20px] shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                {!isNarrow && <span className="whitespace-nowrap truncate leading-none">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Compact Store Info & Collapse Footer */}
        <div className="border-t border-slate-800 p-2.5 shrink-0 flex flex-col gap-1.5">
          {!isNarrow && (
            <div className="px-3 py-2 rounded-lg bg-slate-800/60">
              <div className="text-[12.5px] font-semibold text-white truncate">{state.settings.shopName}</div>
              <div className="text-[11px] text-slate-400 truncate tabular-nums">
                {state.settings.city} · FY {state.settings.financialYear}
              </div>
            </div>
          )}
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer ${
                isNarrow ? 'justify-center px-2' : ''
              }`}
            >
              {isNarrow ? <PanelLeftOpen className="w-[18px] h-[18px] shrink-0" /> : <PanelLeftClose className="w-[18px] h-[18px] shrink-0" />}
              {!isNarrow && <span>Collapse sidebar</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="no-print min-h-screen flex bg-[#F4F6F9]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-[272px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[276px] max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-[56px] bg-white border-b border-slate-200 px-4 sm:px-5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-[14px] min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap font-medium">SmartTech ERP</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-bold text-slate-900 truncate whitespace-nowrap">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {can('sales', 'create') && (
              <button
                type="button"
                onClick={() => navigate('sales', 'new_pos')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">New Bill</span>
                <span className="sm:hidden">Bill</span>
              </button>
            )}

            {/* User Profile / Role Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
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
                  <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-lg shadow-lg z-20 py-1.5">
                    <div className="px-3 py-1.5 border-b border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Switch Demo Role</div>
                    </div>
                    {state.staff
                      .filter((s) => s.active)
                      .map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            loginAsUser(u.id);
                            setUserMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-[13px] hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            currentUser?.id === u.id ? 'text-[#1D4ED8] font-semibold bg-blue-50/60' : 'text-slate-700'
                          }`}
                        >
                          <span>{u.name}</span>
                          <span className="text-[11px] text-slate-500 font-normal">{u.role}</span>
                        </button>
                      ))}
                    <div className="border-t border-slate-100 mt-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          logout();
                        }}
                        className="w-full text-left px-3 py-2 text-[13px] font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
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

        {/* Full-Width ERP Workspace */}
        <main className="flex-1 w-full px-4 sm:px-5 py-4">{children}</main>
      </div>
    </div>
  );
}
