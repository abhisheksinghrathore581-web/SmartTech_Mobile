import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ShieldAlert,
  KeyRound,
  Activity,
  Database,
} from 'lucide-react';
import { useLoginForm } from './useLoginForm';
import { BrandLogo } from '../ui/BrandLogo';
import { Footer } from '../ui/Footer';

const ADMIN_CAPABILITIES = [
  {
    icon: KeyRound,
    title: 'Full RBAC & Role Matrix',
    description: 'Configure roles, permission sets, and staff login access across the store.',
  },
  {
    icon: Activity,
    title: 'Audit Trail & Governance',
    description: 'Monitor user sessions, sensitive actions, and financial adjustments.',
  },
  {
    icon: Database,
    title: 'Platform & Tenant Control',
    description: 'Unrestricted access to all 29 MongoDB collections and ERP operations.',
  },
];

export function SuperAdminLoginScreen() {
  const {
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    toggleShowPassword,
    error,
    submitting,
    backendHealth,
    checkBackendHealth,
    handleSubmit,
  } = useLoginForm({ superAdmin: true });

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden w-full bg-[#070B14] text-white flex flex-col justify-between px-5 py-5 sm:px-10">
      {/* Subtle Ambient Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'radial-gradient(#818CF8 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[300px] rounded-full bg-indigo-600/20 blur-3xl" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandLogo inverse />
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-[11px] font-semibold tracking-wide uppercase">
            <ShieldAlert className="w-3 h-3" />
            Super Admin
          </span>
        </div>

        <button
          type="button"
          onClick={checkBackendHealth}
          title="Click to re-check backend connection"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-medium border bg-white/5 border-white/10 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              backendHealth === 'online'
                ? 'bg-emerald-400'
                : backendHealth === 'offline'
                  ? 'bg-red-400'
                  : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span>
            {backendHealth === 'online'
              ? 'API Connected'
              : backendHealth === 'offline'
                ? 'API Offline'
                : 'Checking API...'}
          </span>
        </button>
      </header>

      {/* Center Console Card */}
      <main className="relative z-10 max-w-5xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-white/10 bg-[#0D1322]/90 shadow-2xl shadow-black/50 backdrop-blur-md">
        {/* Left Privilege Panel */}
        <div className="hidden lg:flex lg:col-span-6 p-8 xl:p-10 flex-col justify-between bg-gradient-to-br from-[#11192E] via-[#0D1322] to-[#0A0F1C] border-r border-white/10">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-indigo-300 text-[11px] font-semibold tracking-wider uppercase">
              <ShieldAlert className="w-3.5 h-3.5" />
              Restricted Platform Console
            </div>

            <h1 className="mt-4 text-[26px] xl:text-[30px] font-semibold tracking-tight leading-[1.2] text-white">
              Super Admin Control Center
            </h1>
            <p className="mt-2 text-[13.5px] text-slate-300 leading-relaxed">
              Dedicated root-level sign-in for SmartTech Mobile ERP. Only accounts assigned the <span className="text-indigo-300 font-medium">Super Admin</span> role can authenticate here.
            </p>

            <div className="mt-6 space-y-2.5">
              {ADMIN_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="flex items-start gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/10"
                  >
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/25 flex items-center justify-center shrink-0 text-indigo-300">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-white">{cap.title}</div>
                      <div className="text-[12px] text-slate-400 mt-0.5 leading-snug">{cap.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 mt-5 border-t border-white/10 flex items-center justify-between text-[11.5px] text-slate-400">
            <span>Role Enforcement: Super Admin Only</span>
            <span className="font-mono text-indigo-300">/api/auth/sa/login</span>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-6 bg-white text-slate-900 p-7 sm:p-9 xl:p-10 flex flex-col justify-center">
          <div className="mb-5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-semibold uppercase tracking-wide mb-2.5">
              Elevated Access
            </div>
            <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">Super Admin Sign In</h2>
            <p className="text-[13px] text-slate-500 mt-1">
              Enter your platform Super Admin credentials to unlock all system modules.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="sa-login-email" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                Super Admin Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="sa-login-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 pl-10 pr-3.5 text-[13.5px] text-slate-900 bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-600 transition-all"
                  placeholder="superadmin@smarttechmobile.local"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sa-login-password" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="sa-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 pl-10 pr-11 text-[13.5px] text-slate-900 bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-600 transition-all"
                  placeholder="Enter Super Admin password"
                />
                <button
                  type="button"
                  onClick={toggleShowPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 mt-1 inline-flex items-center justify-center gap-2 text-[13.5px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 rounded-lg shadow-sm shadow-indigo-600/25 transition-all cursor-pointer"
            >
              {submitting ? 'Verifying Super Admin...' : 'Sign In to Super Admin'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <Footer variant="inline" className="mt-5 pt-4" />
        </div>
      </main>

      {/* Bottom Link */}
      <footer className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between text-[12px] text-slate-400">
        <span>SmartTech Mobile ERP · Platform Governance</span>
        <Link to="/login" className="text-indigo-300 hover:text-white font-medium transition-colors">
          ← Back to Store Login
        </Link>
      </footer>
    </div>
  );
}
