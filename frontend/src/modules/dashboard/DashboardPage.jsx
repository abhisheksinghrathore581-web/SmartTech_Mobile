import { useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, ArrowRight, ShoppingBag, ReceiptIndianRupee, ShieldCheck, Boxes, RefreshCw } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { formatDate, formatINR } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';

const EMPTY_METRICS = {
  todaySales: 0,
  todayInvoices: 0,
  netSales: 0,
  totalRevenue: 0,
  salesReturnTotal: 0,
  netPurchases: 0,
  grossProfit: 0,
  totalExpenses: 0,
  netProfit: 0,
  outputGst: 0,
  inputGst: 0,
  netGstPayable: 0,
  totalReceivables: 0,
  totalPayables: 0,
  stockValue: 0,
  totalStockUnits: 0,
  lowStockProducts: [],
  activeWarranties: 0,
  confirmedSalesCount: 0,
  draftSalesCount: 0,
  imeisInStock: 0,
  imeisSold: 0,
  monthlyTrend: [],
  categorySplit: [],
  paymentModeSplit: [],
};

export function DashboardPage() {
  const {
    dashboardData,
    dashboardLoading,
    dashboardError,
    refreshDashboard,
    navigate,
    can,
  } = useERP();

  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);

  const metrics = dashboardData?.metrics || EMPTY_METRICS;
  const recentSales = dashboardData?.recentSales || [];
  const openJobs = dashboardData?.openJobs || [];
  const storeName = dashboardData?.tenant?.businessName || 'SmartTech Mobile';
  const storeLocation = dashboardData?.tenant?.state || 'Store';

  const statusText = dashboardLoading
    ? 'Fetching live data from MongoDB...'
    : dashboardError
      ? `Backend connection error: ${dashboardError}`
      : 'Live figures from MongoDB';

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`${storeName}${storeLocation ? `, ${storeLocation}` : ''} · ${statusText}`}
        actions={
          <>
            <button
              type="button"
              onClick={refreshDashboard}
              disabled={dashboardLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dashboardLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {can('purchases', 'create') && (
              <button
                type="button"
                onClick={() => navigate('purchases', 'new_purchase')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Add Purchase
              </button>
            )}
            {can('sales', 'create') && (
              <button
                type="button"
                onClick={() => navigate('sales', 'new_pos')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New GST Invoice
              </button>
            )}
          </>
        }
      />

      {dashboardError && (
        <div className="mb-5 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-[13px] text-red-700 flex items-center justify-between gap-3">
          <span>Unable to fetch dashboard data from backend: {dashboardError}</span>
          <button
            type="button"
            onClick={refreshDashboard}
            className="px-3 py-1 rounded-md bg-white border border-red-200 text-red-700 font-medium hover:bg-red-100 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <StatCard
          label="Net Sales (FY 26-27)"
          value={formatINR(metrics.netSales)}
          subtext={`${metrics.confirmedSalesCount} confirmed · ${metrics.draftSalesCount} draft`}
          onClick={() => navigate('sales')}
        />
        <StatCard
          label="Inventory Valuation"
          value={formatINR(metrics.stockValue)}
          subtext={`${metrics.imeisInStock} IMEIs · ${metrics.totalStockUnits} total units`}
          onClick={() => navigate('inventory')}
        />
        <StatCard
          label="Customer Receivables"
          value={formatINR(metrics.totalReceivables)}
          subtext={`Supplier payables: ${formatINR(metrics.totalPayables)}`}
          onClick={() => navigate('accounts')}
        />
        <StatCard
          label="Estimated Net Profit"
          value={formatINR(metrics.netProfit)}
          subtext={`Gross: ${formatINR(metrics.grossProfit)} · Exp: ${formatINR(metrics.totalExpenses)}`}
          onClick={() => navigate('reports')}
        />
      </div>

      {/* Secondary Operational Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <StatCard
          label="Today's Billing"
          value={formatINR(metrics.todaySales)}
          subtext={`${metrics.todayInvoices} invoice(s) today`}
          onClick={() => navigate('sales')}
        />
        <StatCard
          label="Net Purchases"
          value={formatINR(metrics.netPurchases)}
          subtext={`Input GST credit: ${formatINR(metrics.inputGst)}`}
          onClick={() => navigate('purchases')}
        />
        <StatCard
          label="Net GST Payable"
          value={formatINR(metrics.netGstPayable)}
          subtext={`Output: ${formatINR(metrics.outputGst)} · Input: ${formatINR(metrics.inputGst)}`}
          onClick={() => navigate('reports', 'gst')}
        />
        <StatCard
          label="Service & Low Stock"
          value={`${metrics.activeWarranties} Jobs · ${metrics.lowStockProducts.length} Low`}
          subtext="Active repairs & reorder alerts"
          onClick={() => navigate(metrics.activeWarranties > 0 ? 'warranty' : 'inventory')}
        />
      </div>

      {/* Chart + Revenue Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">Sales vs Purchases Trend</h2>
              <p className="text-[12px] text-slate-500">Confirmed GST transactions grouped by month (INR)</p>
            </div>
            <div className="flex items-center gap-4 text-[12px] text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]" />
                Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                Purchases
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            {metrics.monthlyTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[13px] text-slate-500">
                Record confirmed sales or purchases to visualize monthly trends.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.monthlyTrend} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11.5, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${Math.round(v / 1000)}k`}`}
                  />
                  <Tooltip
                    formatter={(val) => formatINR(val)}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12.5px',
                    }}
                  />
                  <Bar dataKey="sales" name="Sales" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="purchases" name="Purchases" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-[15px] font-semibold text-slate-900">Revenue by Category</h2>
            <p className="text-[12px] text-slate-500">Share of confirmed invoice revenue</p>
          </div>
          <div className="space-y-3.5 flex-1">
            {metrics.categorySplit.length === 0 ? (
              <div className="text-[13px] text-slate-500 py-8 text-center">No confirmed sales yet.</div>
            ) : (
              metrics.categorySplit.map((cat) => {
                const pct = metrics.totalRevenue > 0 ? Math.round((cat.value / metrics.totalRevenue) * 100) : 0;
                return (
                  <div key={cat.name}>
                    <div className="flex items-center justify-between text-[12.5px] mb-1">
                      <span className="font-medium text-slate-800 truncate">{cat.name}</span>
                      <span className="text-slate-600 tabular-nums shrink-0 ml-2">
                        {formatINR(cat.value)} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#1D4ED8] rounded-full" style={{ width: `${Math.max(3, pct)}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="text-[12px] font-medium text-slate-500 mb-2">Receipts by Mode</div>
            <div className="space-y-1.5 text-[12.5px]">
              {metrics.paymentModeSplit.map((pm) => (
                <div key={pm.name} className="flex justify-between">
                  <span className="text-slate-600">{pm.name}</span>
                  <span className="font-medium text-slate-900 tabular-nums">{formatINR(pm.value)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Invoices */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-[15px] font-semibold text-slate-900">Recent Invoices</h2>
            <button
              type="button"
              onClick={() => navigate('sales')}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                  <th className="px-4 py-2.5">Invoice</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {recentSales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-slate-500">
                      No invoices recorded in database yet.
                    </td>
                  </tr>
                ) : (
                  recentSales.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => navigate('sales', { viewInvoiceId: inv.id })}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-2.5 font-mono text-[12.5px] font-medium text-[#1D4ED8] whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800 truncate max-w-[180px]">{inv.customerName}</td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDate(inv.date)}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(inv.payInfo.grandTotal)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap text-slate-600">
                        {inv.payInfo.balance > 0 ? (
                          <span className="text-red-700 font-medium">{formatINR(inv.payInfo.balance)}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusText status={inv.payInfo.label} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Side Alerts: Low Stock + Active Service Jobs */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Boxes className="w-4 h-4 text-slate-500" />
                <h2 className="text-[14px] font-semibold text-slate-900">Low Stock Alerts</h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('inventory')}
                className="text-[12px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Inventory
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {metrics.lowStockProducts.length === 0 ? (
                <div className="px-4 py-5 text-[12.5px] text-slate-500 text-center">All products are above reorder levels.</div>
              ) : (
                metrics.lowStockProducts.slice(0, 4).map((p) => (
                  <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-slate-800 truncate">{p.name}</div>
                      <div className="text-[11.5px] text-slate-500 truncate">{p.variant} · Reorder at {p.reorderLevel}</div>
                    </div>
                    <span className={`text-[12.5px] font-semibold tabular-nums shrink-0 ${p.liveStock === 0 ? 'text-red-700' : 'text-amber-700'}`}>
                      {p.liveStock} left
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-500" />
                <h2 className="text-[14px] font-semibold text-slate-900">Active Service Jobs</h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('warranty')}
                className="text-[12px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Service Desk
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {openJobs.length === 0 ? (
                <div className="px-4 py-5 text-[12.5px] text-slate-500 text-center">No pending repair or warranty jobs.</div>
              ) : (
                openJobs.map((j) => (
                  <div key={j.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-slate-800 truncate">{j.customerName}</div>
                      <div className="text-[11.5px] text-slate-500 truncate">{j.jobNumber} · {j.productName}</div>
                    </div>
                    <StatusText status={j.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Module Launch Bar */}
      <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-slate-600">
        <span className="font-medium text-slate-400">Shortcuts:</span>
        <button type="button" onClick={() => navigate('sales', 'new_pos')} className="inline-flex items-center gap-1.5 hover:text-[#1D4ED8] cursor-pointer">
          <ReceiptIndianRupee className="w-3.5 h-3.5" /> Open POS Billing
        </button>
        <button type="button" onClick={() => navigate('inventory', 'imei')} className="inline-flex items-center gap-1.5 hover:text-[#1D4ED8] cursor-pointer">
          <Boxes className="w-3.5 h-3.5" /> Lookup IMEI Serial
        </button>
        <button type="button" onClick={() => navigate('accounts')} className="hover:text-[#1D4ED8] cursor-pointer">
          Record Customer Receipt
        </button>
        <button type="button" onClick={() => navigate('reports', 'gst')} className="hover:text-[#1D4ED8] cursor-pointer">
          View GST Summary
        </button>
      </div>
    </div>
  );
}
