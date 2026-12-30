import { useEffect, useState } from 'react';
import { Save, KeyRound, Eye, EyeOff, User, Shield, Mail, Phone } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { formatDateTime, getInitials } from '../../utils/format';

export function ProfilePage() {
  const { currentUser, dashboardData, updateProfile, notify } = useERP();
  const isPlatformSuperAdmin = Boolean(currentUser?.isPlatformSuperAdmin);
  const isTenantEmailReadOnly = !isPlatformSuperAdmin && currentUser?.role === 'Owner';
  const [name, setName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setName(currentUser?.name || '');
    setPhone(currentUser?.phone || '');
    setEmail(currentUser?.email || '');
  }, [currentUser]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!isPlatformSuperAdmin && !name.trim()) {
      notify('Display name is required.', 'error');
      return;
    }
    if (!isTenantEmailReadOnly && !email.trim()) {
      notify('Email address is required.', 'error');
      return;
    }
    if (!isPlatformSuperAdmin && (phone.trim() || currentUser?.phone) && !/^\d{10}$/.test(phone.trim())) {
      notify('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const payload = isPlatformSuperAdmin
        ? { email: email.trim() }
        : {
            name: name.trim(),
            phone: phone.trim() || undefined,
          };
      if (!isPlatformSuperAdmin && !isTenantEmailReadOnly) {
        payload.email = email.trim();
      }
      await updateProfile(payload);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!currentPassword) {
      notify('Enter your current password.', 'error');
      return;
    }
    if (newPassword.length < 6) {
      notify('New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('New password and confirmation do not match.', 'error');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await updateProfile({ currentPassword, newPassword });
      if (res.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const storeName = dashboardData?.tenant?.businessName || 'SmartTech Mobile';

  return (
    <div>
      <PageHeader
        title="My Profile"
        subtitle="Manage your personal account details, contact number, and login password"
      />

      <div className="w-full space-y-5">
        {/* Account Overview Card */}
        <section className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white text-[18px] font-bold flex items-center justify-center shrink-0 shadow-xs">
              {getInitials(currentUser?.name)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[17px] font-semibold text-slate-900 truncate">{currentUser?.name}</h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-medium bg-blue-50 text-[#2563EB] border border-blue-200">
                  <Shield className="w-3 h-3" />
                  {currentUser?.role}
                </span>
              </div>
              <div className="text-[13.5px] text-slate-500 mt-0.5 truncate">{currentUser?.email}</div>
              <div className="text-[12.5px] text-slate-400 mt-0.5">
                {isPlatformSuperAdmin ? 'Platform Super Admin (Global Access)' : storeName}
                {currentUser?.lastLogin ? ` · Last login: ${formatDateTime(currentUser.lastLogin)}` : ''}
              </div>
            </div>
          </div>
        </section>

        {/* Personal & Account Info */}
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <User className="w-4.5 h-4.5 text-[#2563EB]" />
                <h3 className="text-[15.5px] font-semibold text-slate-900">Account Information</h3>
              </div>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                {isPlatformSuperAdmin
                  ? 'Platform Super Admin accounts are tenant-independent (not tied to a store staff record).'
                  : 'Updates are saved directly to your MongoDB user and staff profile.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!isPlatformSuperAdmin && (
              <>
                <div>
                  <label htmlFor="profile-name" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="profile-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-10 pl-9.5 pr-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                      placeholder="Enter your name"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="profile-phone" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                    Phone Number (10-digit)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="profile-phone"
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="w-full h-10 pl-9.5 pr-3 text-[13.5px] font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                      placeholder="e.g. 9829045120"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="profile-email" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                Email Address *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-email"
                  type="email"
                  disabled={isTenantEmailReadOnly}
                  readOnly={isTenantEmailReadOnly}
                  value={email}
                  onChange={(e) => {
                    if (!isTenantEmailReadOnly) setEmail(e.target.value);
                  }}
                  className={`w-full h-10 pl-9.5 pr-3 text-[13.5px] rounded-lg focus:outline-none ${
                    isTenantEmailReadOnly
                      ? 'border border-slate-200 bg-slate-50 text-slate-600 cursor-not-allowed'
                      : 'border border-slate-300 focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]'
                  }`}
                  placeholder="you@smarttechmobile.local"
                />
              </div>
              {isTenantEmailReadOnly && (
                <p className="mt-1 text-[11.5px] text-slate-500">
                  Read-only — tenant subscription is active on this email.
                </p>
              )}
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Assigned Role</label>
              <input
                type="text"
                disabled
                value={currentUser?.role || ''}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[42px] w-full sm:w-auto text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <KeyRound className="w-4.5 h-4.5 text-[#2563EB]" />
                <h3 className="text-[15.5px] font-semibold text-slate-900">Change Password</h3>
              </div>
              <p className="text-[12.5px] text-slate-500 mt-0.5">Verify your current password to update login credentials.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPasswords ? 'Hide' : 'Show'} passwords
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="current-password" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                Current Password *
              </label>
              <input
                id="current-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                placeholder="Enter current password"
              />
            </div>

            <div>
              <label htmlFor="new-password" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                New Password *
              </label>
              <input
                id="new-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                placeholder="Min 6 characters"
              />
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-[12.5px] font-medium text-slate-700 mb-1">
                Confirm New Password *
              </label>
              <input
                id="confirm-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-10 px-3 text-[13.5px] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                placeholder="Re-enter new password"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[42px] w-full sm:w-auto text-[13.5px] font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
