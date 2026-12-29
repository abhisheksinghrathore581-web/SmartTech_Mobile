import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Box, Users, XCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import { useERP } from '../../context/ERPContext';
import { SkeletonStatCards, SkeletonBlock } from '../../components/ui/Skeleton';

export function PlatformDashboardPage() {
  const navigate = useNavigate();
  const { notify } = useERP();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState({
    metrics: {
      activeTenants: 0,
      totalProducts: 0,
      systemUsers: 0,
      suspendedTenants: 0,
    },
    recentTenants: [],
  });

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await api.sa.getOverview();
        if (active && res?.data) {
          setOverview(res.data);
        }
      } catch (err) {
        if (active) notify(err.message || 'Failed to load platform overview.', 'error');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [notify]);

  const { metrics, recentTenants } = overview;

  const kpiCards = [
    {
      label: 'Active Tenants',
      value: metrics.activeTenants,
      icon: Building2,
      iconBg: 'bg-slate-100 text-slate-700',
    },
    {
      label: 'Total Products',
      value: metrics.totalProducts,
      icon: Box,
      iconBg: 'bg-blue-50 text-[#1D4ED8]',
    },
    {
      label: 'System Users',
      value: metrics.systemUsers,
      icon: Users,
      iconBg: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Suspended Tenants',
      value: metrics.suspendedTenants,
      icon: XCircle,
      iconBg: 'bg-rose-50 text-rose-500',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900">Platform Overview</h1>
        <p className="text-[13.5px] sm:text-[14px] text-slate-500 mt-1">
          Global platform statistics and recent activity across all tenant stores.
        </p>
      </div>

      {/* KPI Strip */}
      {loading ? (
        <SkeletonStatCards />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white border border-slate-200/90 rounded-xl p-5 flex items-center gap-4 shadow-[var(--erp-shadow-xs)] hover:border-slate-300 transition-colors"
              >
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[24px] font-bold leading-tight text-slate-900 tabular-nums">
                    {card.value}
                  </div>
                  <div className="text-[13px] text-slate-500 mt-0.5">{card.label}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Tenant Organizations */}
      <section className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[var(--erp-shadow-xs)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="w-4.5 h-4.5 text-[#2563EB]" />
              <h2 className="text-[16px] font-semibold text-slate-900">Recent Tenant Organizations</h2>
            </div>
            <p className="text-[13px] text-slate-500 mt-0.5">
              The latest organizations added to the platform
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/sa/tenants')}
            className="px-4 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer self-start sm:self-auto"
          >
            View All Tenants
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            <SkeletonBlock className="h-18 w-full rounded-xl" />
            <SkeletonBlock className="h-18 w-full rounded-xl" />
          </div>
        ) : recentTenants.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-slate-500 border border-dashed border-slate-200 rounded-xl">
            No tenant organizations found in MongoDB.
          </div>
        ) : (
          <div className="space-y-3">
            {recentTenants.map((tenant) => (
              <div
                key={tenant._id}
                onClick={() => navigate('/sa/tenants')}
                className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-slate-900 truncate">
                      {tenant.businessName}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[12px] text-slate-500">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          tenant.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : tenant.status === 'suspended'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {tenant.status.charAt(0).toUpperCase() + tenant.status.slice(1)}
                      </span>
                      {tenant.state && <span>{tenant.state}</span>}
                      <span>
                        {tenant.gstin ? `GSTIN: ${tenant.gstin}` : `Email: ${tenant.email}`}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
