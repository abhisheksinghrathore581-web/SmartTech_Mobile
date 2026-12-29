import { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { BrandLogo } from '../ui/BrandLogo';
import { ArrowRight } from 'lucide-react';

export function LoginScreen() {
  const { state, login } = useERP();
  const [email, setEmail] = useState('owner@smarttech.in');
  const [password, setPassword] = useState('demo');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Enter both email and password.');
      return;
    }
    const res = login(email, password);
    if (!res.ok) setError(res.error);
  };

  const quickLogin = (staff) => {
    setEmail(staff.email);
    setPassword(staff.password);
    const res = login(staff.email, staff.password);
    if (!res.ok) setError(res.error);
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        {/* Left info pane */}
        <div className="md:col-span-5 bg-slate-900 text-white p-7 flex flex-col justify-between">
          <div>
            <BrandLogo inverse />
            <h1 className="mt-8 text-[22px] font-semibold tracking-tight leading-snug text-balance">
              Retail billing &amp; IMEI inventory control for mobile stores.
            </h1>
            <p className="mt-3 text-[13px] text-slate-300 leading-relaxed">
              Manage purchases, serial-tracked handsets, GST invoicing (CGST/SGST/IGST), customer ledgers, and warranty repairs in one unified workspace.
            </p>
          </div>
          <div className="mt-8 pt-5 border-t border-slate-700/80 text-[12px] text-slate-300 space-y-1">
            <div className="font-medium text-white">{state.settings.shopName}</div>
            <div>{state.settings.city}, {state.settings.state} · FY {state.settings.financialYear}</div>
            <div className="font-mono text-slate-400">GSTIN: {state.settings.gstin}</div>
          </div>
        </div>

        {/* Right sign-in form */}
        <div className="md:col-span-7 p-7 sm:p-9">
          <h2 className="text-[18px] font-semibold text-slate-900">Sign in to ERP</h2>
          <p className="text-[13px] text-slate-500 mt-1">Use your staff credentials or choose a demo role below.</p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Email address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#1D4ED8]"
                placeholder="you@smarttech.in"
              />
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#1D4ED8]"
                placeholder="Enter password"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 inline-flex items-center justify-center gap-2 text-[13.5px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
            >
              Sign In
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-7 pt-5 border-t border-slate-200">
            <div className="text-[12px] font-medium text-slate-500 mb-2.5">Demo staff accounts (password: demo)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {state.staff.filter((s) => s.active).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => quickLogin(s)}
                  className="text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:border-[#1D4ED8] hover:bg-blue-50/40 transition-colors cursor-pointer"
                >
                  <div className="text-[13px] font-medium text-slate-900">{s.role}</div>
                  <div className="text-[11.5px] text-slate-500 truncate">{s.email}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
