import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Smartphone,
  ReceiptIndianRupee,
  ShieldCheck,
} from 'lucide-react';
import { useLoginForm } from './useLoginForm';
import { BrandLogo } from '../ui/BrandLogo';
import { Footer } from '../ui/Footer';

const HIGHLIGHTS = [
  {
    icon: Smartphone,
    title: 'IMEI & Serial Inventory',
    description: 'Track every handset from supplier purchase through sale, warranty, and returns.',
  },
  {
    icon: ReceiptIndianRupee,
    title: 'GST Billing & Ledgers',
    description: 'Generate GST-compliant invoices with partial payments and party balance tracking.',
  },
  {
    icon: ShieldCheck,
    title: 'Service Desk & RBAC',
    description: 'Manage repair jobs, stock adjustments, and database-enforced staff permissions.',
  },
];

export function LoginScreen() {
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
  } = useLoginForm();

  const statusBadge = (
    <button
      type="button"
      onClick={checkBackendHealth}
      title="Click to re-check backend connection"
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-medium border transition-colors cursor-pointer bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
    >
      <span
        className={`w-2 h-2 rounded-full ${backendHealth === 'online'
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
  );

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden w-full grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left Full-Height Brand & Feature Showcase */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative h-full overflow-hidden bg-[#0F172A] text-white p-8 xl:p-11 flex-col justify-between">
        {/* Subtle grid & radial ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94A3B8 1px, transparent 1px), linear-gradient(to bottom, #94A3B8 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-[420px] h-[420px] rounded-full bg-[#2563EB]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-24 w-[380px] h-[380px] rounded-full bg-blue-500/10 blur-3xl"
        />

        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link to="/" className="rounded-lg focus-visible:outline-none">
            <BrandLogo inverse />
          </Link>
          {statusBadge}
        </div>

        {/* Center Editorial Content */}
        <div className="relative z-10 max-w-xl my-auto py-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/25 text-blue-300 text-[11.5px] font-semibold tracking-wide">
            Single-Store Mobile Retail ERP
          </div>

          <h1 className="mt-4 text-[28px] xl:text-[34px] font-bold tracking-tight leading-[1.15] text-white text-balance">
            Retail billing &amp; IMEI inventory control built for mobile stores.
          </h1>

          <p className="mt-3 text-[14px] text-slate-300 leading-relaxed max-w-lg">
            Unify purchases, serial-tracked devices, GST invoicing, customer receivables, and repair service jobs with live MongoDB persistence.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 p-3.5 rounded-xl bg-white/[0.04] border border-white/10 backdrop-blur-xs"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#2563EB]/25 border border-blue-400/25 flex items-center justify-center shrink-0 text-blue-300">
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-white">{item.title}</div>
                    <div className="text-[12.5px] text-slate-300 mt-0.5 leading-snug">{item.description}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Metadata Footer */}
        <div className="relative z-10 pt-4 border-t border-white/10 flex items-center justify-between text-[12px] text-slate-400">
          <span>SmartTech Mobile Store · Single-Tenant Workspace</span>
          <span className="font-mono text-slate-300">Express + MongoDB REST API</span>
        </div>
      </div>

      {/* Right Full-Height Sign-In Panel */}
      <div className="lg:col-span-6 xl:col-span-5 min-h-dvh lg:min-h-0 lg:h-full lg:overflow-hidden flex flex-col justify-between bg-white px-5 py-5 sm:px-10 lg:px-12 xl:px-16">
        {/* Mobile Header (shown when left panel is hidden) */}
        <div className="flex items-center justify-between lg:justify-end gap-4">
          <Link to="/" className="lg:hidden rounded-lg focus-visible:outline-none">
            <BrandLogo />
          </Link>
          <button
            type="button"
            onClick={checkBackendHealth}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border border-slate-200 bg-slate-50 text-slate-700 cursor-pointer"
          >
            <span
              className={`w-2 h-2 rounded-full ${backendHealth === 'online'
                ? 'bg-emerald-500'
                : backendHealth === 'offline'
                  ? 'bg-red-500'
                  : 'bg-amber-500 animate-pulse'
                }`}
            />
            {backendHealth === 'online' ? 'API Connected' : backendHealth === 'offline' ? 'API Offline' : 'Checking'}
          </button>
        </div>

        {/* Centered Form */}
        <div className="w-full max-w-[400px] mx-auto my-auto py-4 erp-page-enter">
          <div className="mb-6">
            <h2 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900">Sign in to SmartTech ERP</h2>
            <p className="text-[13.5px] text-slate-500 mt-1.5 leading-relaxed">
              Enter your credentials to access your store workspace or platform console.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              >
                <AlertCircle className="w-4.5 h-4.5 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-[13px] font-medium text-slate-700 mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 pl-10.5 pr-3.5 text-[14px] text-slate-900 bg-white border border-slate-300 rounded-xl placeholder:text-slate-400 focus:outline-none focus:ring-3 focus:ring-blue-500/15 focus:border-[#2563EB] transition-all"
                  placeholder="admin@smarttechmobile.local"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-[13px] font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 pl-10.5 pr-11 text-[14px] text-slate-900 bg-white border border-slate-300 rounded-xl placeholder:text-slate-400 focus:outline-none focus:ring-3 focus:ring-blue-500/15 focus:border-[#2563EB] transition-all"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  onClick={toggleShowPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 mt-1 inline-flex items-center justify-center gap-2 text-[14px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-60 rounded-xl shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <Footer variant="inline" />
        </div>

        {/* Bottom Panel Footer */}
        <div className="text-[12px] text-slate-400 flex items-center justify-between pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-[#2563EB] font-medium transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Project Overview</span>
          </Link>
          <span>Authorized store staff only</span>
        </div>
      </div>
    </div>
  );
}
