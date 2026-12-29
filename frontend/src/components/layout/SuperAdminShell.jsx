import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  Building2,
  Menu,
  X,
  ChevronDown,
  User,
  LogOut,
  ChevronRight,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { Footer } from '../ui/Footer';
import { getInitials } from '../../utils/format';

const SA_NAV_ITEMS = [
  { path: '/sa/dashboard', label: 'Dashboard', icon: LayoutGrid },
  { path: '/sa/tenants', label: 'Tenant Management', icon: Building2 },
];

export function SuperAdminShell() {
  const { currentUser, logout, routerNavigate } = useERP();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const breadcrumbLabel = location.pathname.startsWith('/sa/tenants')
    ? 'Tenant Management'
    : location.pathname.startsWith('/sa/profile')
      ? 'My Profile'
      : 'Dashboard';

  const sidebarContent = (isMobile = false) => {
    const isNarrow = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none">
        {/* Top Brand Block */}
        <div
          className={`h-[64px] flex items-center border-b border-slate-100 shrink-0 ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white text-[13px] font-bold flex items-center justify-center shrink-0">
              SA
            </div>
            {!isNarrow && (
              <div className="min-w-0 leading-tight">
                <div className="text-[13.5px] font-bold tracking-tight text-slate-900 truncate">
                  SMARTTECH ERP
                </div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase mt-0.5">
                  SUPER ADMIN
                </div>
              </div>
            )}
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Minimal 2-item Navigation */}
        <nav className="flex-1 p-3 space-y-1.5">
          {SA_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setMobileOpen(false)}
                title={isNarrow ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg text-[13.5px] transition-colors ${
                    isNarrow ? 'justify-center px-2 py-2.5' : 'px-3.5 py-2.5'
                  } ${
                    isActive
                      ? 'bg-slate-100 text-slate-900 font-semibold'
                      : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-slate-900' : 'text-slate-500'}`} />
                    {!isNarrow && <span className="truncate">{item.label}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>
    );
  };

  return (
    <div className="no-print min-h-screen flex bg-[#F8FAFC]">
      {/* Desktop Light Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[256px] max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-[64px] bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileOpen(true);
                } else {
                  setCollapsed((c) => !c);
                }
              }}
              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Toggle sidebar"
            >
              <Menu className="w-4.5 h-4.5" />
            </button>

            <div className="flex items-center gap-2 text-[13.5px] min-w-0">
              <span className="text-slate-500 font-medium">Platform</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-900 truncate">{breadcrumbLabel}</span>
            </div>
          </div>

          {/* Right User Profile Menu */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setUserMenuOpen((o) => !o)}
              className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 text-[11.5px] font-bold flex items-center justify-center shrink-0">
                {getInitials(currentUser?.name || 'System SuperAdmin')}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-[13px] font-semibold text-slate-900 whitespace-nowrap">
                  System SuperAdmin
                </div>
                <div className="text-[11px] text-slate-500 whitespace-nowrap">
                  Platform Administrator
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {userMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-lg shadow-lg z-20 py-1.5">
                  <div className="px-3 py-2 border-b border-slate-100">
                    <div className="text-[12.5px] font-semibold text-slate-900 truncate">
                      {currentUser?.email}
                    </div>
                    <div className="text-[11px] text-slate-500">Platform Administrator</div>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        routerNavigate('/sa/profile');
                      }}
                      className="w-full text-left px-3 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <User className="w-4 h-4 text-slate-400" />
                      Profile
                    </button>
                  </div>
                  <div className="border-t border-slate-100 pt-1">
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
        </header>

        {/* Workspace */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-5 sm:px-8 py-6">
          <Outlet />
        </main>

        {/* Fixed Standard Footer */}
        <Footer className="sticky bottom-0 z-30" />
      </div>
    </div>
  );
}
