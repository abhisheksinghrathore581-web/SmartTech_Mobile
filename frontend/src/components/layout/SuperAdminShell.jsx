import { useEffect, useRef, useState } from 'react';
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

export function SuperAdminShell({ children }) {
  const { currentUser, logout, routerNavigate } = useERP();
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

  const breadcrumbLabel =
    location.pathname.endsWith('/403') || location.pathname.endsWith('/forbidden')
      ? '403 Forbidden'
      : location.pathname.startsWith('/sa/tenants')
        ? 'Tenant Management'
        : location.pathname.startsWith('/sa/profile')
          ? 'My Profile'
          : 'Dashboard';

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
        {/* Top Brand Block */}
        <div
          className={`h-[64px] flex items-center border-b border-slate-800/90 shrink-0 ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#2563EB] text-white text-[13px] font-bold flex items-center justify-center shrink-0 shadow-xs shadow-blue-600/25">
              SA
            </div>
            {!isNarrow && (
              <div className="min-w-0 leading-tight">
                <div className="text-[14px] font-bold tracking-tight text-white truncate">
                  SmartTech ERP
                </div>
                <div className="text-[10.5px] font-semibold tracking-wider text-blue-300 uppercase mt-0.5">
                  Super Admin
                </div>
              </div>
            )}
          </div>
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

        {/* Navigation */}
        <nav aria-label="Super Admin navigation" className="flex-1 p-3 space-y-1.5">
          {SA_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setMobileOpen(false)}
                title={isNarrow ? item.label : undefined}
                className={({ isActive }) =>
                  `min-h-[42px] flex items-center gap-3 rounded-lg text-[13.5px] font-semibold transition-all duration-150 ${
                    isNarrow ? 'justify-center px-2 py-2.5' : 'px-3.5 py-2.5'
                  } ${
                    isActive
                      ? 'bg-[#2563EB] text-white shadow-sm shadow-blue-950/40'
                      : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    {!isNarrow && <span className="truncate">{item.label}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {!isNarrow && (
          <div className="p-3 border-t border-slate-800/90">
            <div className="px-3 py-2 rounded-lg bg-slate-800/70 border border-slate-700/60">
              <div className="text-[12.5px] font-semibold text-white">Platform Console</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Tenant-Independent Scope</div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="no-print h-dvh w-full overflow-hidden flex bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-full transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px] erp-fade-in"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[268px] max-w-[85vw] h-full z-10 shadow-2xl erp-drawer-enter">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="h-[64px] bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 z-30">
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
              className="min-w-[40px] min-h-[40px] -ml-1.5 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Toggle sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 text-[13.5px] sm:text-[14px] min-w-0">
              <span className="text-slate-400 font-medium">Platform</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="font-bold text-slate-900 truncate">{breadcrumbLabel}</span>
            </div>
          </div>

          {/* Right User Profile Menu */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setUserMenuOpen((o) => !o)}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              className="min-h-[38px] flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="w-7.5 h-7.5 rounded-md bg-[#0F172A] text-white text-[11.5px] font-bold flex items-center justify-center shrink-0">
                {getInitials(currentUser?.name || 'System SuperAdmin')}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-[12.5px] font-semibold text-slate-900 whitespace-nowrap">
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
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg shadow-slate-900/10 z-20 py-1.5 erp-modal-enter"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-100">
                    <div className="text-[13px] font-semibold text-slate-900 truncate">
                      {currentUser?.email}
                    </div>
                    <div className="text-[11.5px] text-slate-500 mt-0.5">Platform Administrator</div>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        routerNavigate('/sa/profile');
                      }}
                      className="w-full min-h-[40px] text-left px-3.5 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <User className="w-4 h-4 text-slate-400" />
                      Profile
                    </button>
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
        </header>

        {/* Scrollable Workspace */}
        <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          <main className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
            <div key={location.pathname} className="erp-page-enter">
              {children || <Outlet />}
            </div>
          </main>
        </div>

        {/* Fixed Standard Footer */}
        <Footer className="shrink-0 z-20" />
      </div>
    </div>
  );
}
