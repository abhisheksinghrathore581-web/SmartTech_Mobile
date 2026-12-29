import { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { BrandLogo } from '../ui/BrandLogo';
import { ArrowRight } from 'lucide-react';

export function LoginScreen() {
  const { login, backendHealth } = useERP();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(email, password);
      if (!res.ok) setError(res.error);
    } finally {
      setSubmitting(false);
    }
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
            <div className="font-medium text-white">SmartTech Mobile ERP</div>
            <div>MongoDB + Express Backend</div>
            <div className="font-mono text-slate-400">
              API Status: {backendHealth === 'online' ? 'Connected' : backendHealth === 'offline' ? 'Offline' : 'Checking...'}
            </div>
          </div>
        </div>

        {/* Right sign-in form */}
        <div className="md:col-span-7 p-7 sm:p-9">
          <h2 className="text-[18px] font-semibold text-slate-900">Sign in to ERP</h2>
          <p className="text-[13px] text-slate-500 mt-1">Sign in with your SmartTech ERP database user credentials.</p>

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
              disabled={submitting}
              className="w-full h-10 inline-flex items-center justify-center gap-2 text-[13.5px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-7 pt-5 border-t border-slate-200 text-[12px] text-slate-500">
            Authentication connects to <span className="font-mono text-slate-700">/api/auth/login</span> and loads live MongoDB data.
          </div>
        </div>
      </div>
    </div>
  );
}
