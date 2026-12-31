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
import {
  Plus,
  ArrowRight,
  ShoppingBag,
  ReceiptIndianRupee,
  ShieldCheck,
  Boxes,
  RefreshCw,
  TrendingUp,
  Wallet,
  CircleDollarSign,
  FileSpreadsheet,
  BarChart3,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { formatDate, formatINR, formatMonthTooltipLabel } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonTableRows } from '../../components/ui/Skeleton';

const EMPTY_METRICS = {
  todaySales: 0,
  todayInvoices: 0,
  netSales: 0,
  totalRevenue: 0,
  salesReturnTotal: 0,
  serviceRevenue: 0,
  serviceCost: 0,
  serviceProfit: 0,
  deliveredServicesCount: 0,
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
    hasPermission,
  } = useERP();

  const canReadSales = hasPermission('sales', 'read');
  const canCreateSales = hasPermission('sales', 'create');
  const canReadPurchases = hasPermission('purchase', 'read');
  const canCreatePurchase = hasPermission('purchase', 'create');
  const canReadProducts = hasPermission('product', 'read');
  const canReadImei = hasPermission('imei', 'read');
  const canReadCustomers = hasPermission('customer', 'read');
  const canReadSuppliers = hasPermission('supplier', 'read');
  const canReadPayments = hasPermission('payment', 'read');
  const canCreatePayment = hasPermission('payment', 'create');
  const canReadJobs = hasPermission('service_job', 'read');
  const canReadReports = can('reports', 'view');

  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);

  const metrics = dashboardData?.metrics || EMPTY_METRICS;
  const recentSales = dashboardData?.recentSales || [];
  const openJobs = dashboardData?.openJobs || [];
  const storeName = dashboardData?.tenant?.businessName || 'SmartTech Mobile';
  const storeLocation = dashboardData?.tenant?.state || 'Store';
  const isInitialLoading = dashboardLoading && !dashboardData;

  const statusText = dashboardLoading
    ? 'Syncing live figures from DB...'
    : dashboardError
      ? `Backend error: ${dashboardError}`
      : 'Live store figures from DB';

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
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${dashboardLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canCreatePurchase && (
              <button
                type="button"
                onClick={() => navigate('purchases', 'new_purchase')}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 text-slate-500" />
                <span>Add Purchase</span>
              </button>
            )}
            {canCreateSales && (
              <button
                type="button"
                onClick={() => navigate('sales', 'new_pos')}
                className="min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-2xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New GST Invoice</span>
              </button>
            )}
          </>
        }
      />

      {dashboardError && (
        <div className="mb-5 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-[13.5px] text-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>Unable to fetch dashboard data from backend: {dashboardError}</span>
          <button
            type="button"
            onClick={refreshDashboard}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 font-semibold hover:bg-red-100 cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 mb-4">
        {canReadSales && (
          <StatCard
            label="Net Sales (FY 26-27)"
            value={formatINR(metrics.netSales)}
            subtext={
              (metrics.serviceRevenue || 0) > 0
                ? `${metrics.confirmedSalesCount} invoices · Repair: ${formatINR(metrics.serviceRevenue)}`
                : `${metrics.confirmedSalesCount} confirmed · ${metrics.draftSalesCount} draft`
            }
            icon={TrendingUp}
            tone="primary"
            loading={isInitialLoading}
            onClick={() => navigate('sales')}
          />
        )}
        {(canReadProducts || canReadImei) && (
          <StatCard
            label={canReadProducts ? 'Inventory Valuation' : 'Tracked IMEIs'}
            value={canReadProducts ? formatINR(metrics.stockValue) : String(metrics.imeisInStock)}
            subtext={
              canReadImei && canReadProducts
                ? `${metrics.imeisInStock} IMEIs · ${metrics.totalStockUnits} total units`
                : canReadProducts
                  ? `${metrics.totalStockUnits} total units`
                  : `${metrics.imeisSold} sold`
            }
            icon={Boxes}
            tone="info"
            loading={isInitialLoading}
            onClick={can('inventory', 'view') ? () => navigate('inventory') : canReadProducts ? () => navigate('master_data') : undefined}
          />
        )}
        {(canReadCustomers || canReadSuppliers || canReadPayments) && (
          <StatCard
            label="Customer Receivables"
            value={formatINR(metrics.totalReceivables)}
            subtext={canReadSuppliers ? `Supplier payables: ${formatINR(metrics.totalPayables)}` : 'Pending customer dues'}
            icon={Wallet}
            tone="warning"
            loading={isInitialLoading}
            onClick={can('accounts', 'view') ? () => navigate('accounts') : undefined}
          />
        )}
        {(canReadReports || canReadSales) && (
          <StatCard
            label="Estimated Net Profit"
            value={formatINR(metrics.netProfit)}
            subtext={
              (metrics.serviceRevenue || 0) > 0 || (metrics.serviceCost || 0) > 0
                ? `Gross: ${formatINR(metrics.grossProfit)} · Repair: ${formatINR(metrics.serviceProfit)} · Exp: ${formatINR(metrics.totalExpenses)}`
                : `Gross: ${formatINR(metrics.grossProfit)} · Exp: ${formatINR(metrics.totalExpenses)}`
            }
            icon={CircleDollarSign}
            tone={metrics.netProfit >= 0 ? 'success' : 'danger'}
            loading={isInitialLoading}
            onClick={canReadReports ? () => navigate('reports') : undefined}
          />
        )}
      </div>

      {/* Secondary Operational Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 mb-6">
        {canReadSales && (
          <StatCard
            label="Today's Billing"
            value={formatINR(metrics.todaySales)}
            subtext={`${metrics.todayInvoices} invoice(s) today`}
            icon={ReceiptIndianRupee}
            tone="primary"
            loading={isInitialLoading}
            onClick={() => navigate('sales')}
          />
        )}
        {canReadPurchases && (
          <StatCard
            label="Net Purchases"
            value={formatINR(metrics.netPurchases)}
            subtext={`Input GST credit: ${formatINR(metrics.inputGst)}`}
            icon={ShoppingBag}
            tone="neutral"
            loading={isInitialLoading}
            onClick={() => navigate('purchases')}
          />
        )}
        {(canReadReports || canReadSales || canReadPurchases) && (
          <StatCard
            label="Net GST Payable"
            value={formatINR(metrics.netGstPayable)}
            subtext={`Output: ${formatINR(metrics.outputGst)} · Input: ${formatINR(metrics.inputGst)}`}
            icon={FileSpreadsheet}
            tone="warning"
            loading={isInitialLoading}
            onClick={canReadReports ? () => navigate('reports', 'gst') : undefined}
          />
        )}
        {(canReadJobs || canReadProducts) && (
          <StatCard
            label="Service & Low Stock"
            value={
              canReadJobs && canReadProducts
                ? `${metrics.activeWarranties} Jobs · ${metrics.lowStockProducts.length} Low`
                : canReadJobs
                  ? `${metrics.activeWarranties} Active Jobs`
                  : `${metrics.lowStockProducts.length} Low Stock`
            }
            subtext="Active repairs & reorder alerts"
            icon={ShieldCheck}
            tone={metrics.lowStockProducts.length > 0 ? 'danger' : 'success'}
            loading={isInitialLoading}
            onClick={() => {
              if (metrics.activeWarranties > 0 && canReadJobs) {
                navigate('warranty');
              } else if (can('inventory', 'view')) {
                navigate('inventory');
              } else if (canReadJobs) {
                navigate('warranty');
              }
            }}
          />
        )}
      </div>

      {/* Chart + Revenue Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl shadow-2xs p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[16px] font-semibold text-slate-900">Sales vs Purchases Trend</h2>
              <p className="text-[12.5px] text-slate-500 mt-0.5">Net sales &amp; purchases after returns (INR)</p>
            </div>
            <div className="flex items-center gap-4 text-[12.5px] text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                Sales
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                Purchases
              </span>
            </div>
          </div>

          <div className="h-[220px] sm:h-[260px] w-full">
            {isInitialLoading ? (
              <div className="h-full rounded-lg bg-slate-100/80 animate-pulse" />
            ) : metrics.monthlyTrend.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                <BarChart3 className="w-8 h-8 text-slate-300 mb-2" />
                <div className="text-[13.5px] font-medium text-slate-700">No monthly trend data yet</div>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Record confirmed sales or purchases to visualize monthly trends.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.monthlyTrend} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    width={52}
                    tick={{ fontSize: 11.5, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${Math.round(v / 1000)}k`}`}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                    labelFormatter={formatMonthTooltipLabel}
                    formatter={(val) => formatINR(val)}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '10px',
                      boxShadow: '0 8px 20px -6px rgb(15 23 42 / 0.12)',
                      fontSize: '13px',
                    }}
                  />
                  <Bar dataKey="sales" name="Sales" fill="#2563EB" radius={[5, 5, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="purchases" name="Purchases" fill="#CBD5E1" radius={[5, 5, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs p-4 sm:p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-[16px] font-semibold text-slate-900">Revenue by Category</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">Share of net sales &amp; service revenue</p>
          </div>
          <div className="space-y-3.5 flex-1">
            {isInitialLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-7 rounded bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : metrics.categorySplit.length === 0 ? (
              <div className="text-[13px] text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                No confirmed sales yet.
              </div>
            ) : (
              metrics.categorySplit.map((cat) => {
                const catBase = metrics.categorySplit.reduce((sum, item) => sum + Math.max(0, Number(item.value) || 0), 0);
                const pct = catBase > 0 ? Math.round((cat.value / catBase) * 100) : 0;
                return (
                  <div key={cat.name}>
                    <div className="flex items-center justify-between text-[13px] mb-1.5">
                      <span className="font-medium text-slate-800 truncate">{cat.name}</span>
                      <span className="text-slate-600 tabular-nums shrink-0 ml-2 font-medium">
                        {formatINR(cat.value)} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="text-[12.5px] font-semibold text-slate-600 mb-2">Receipts by Mode</div>
            {metrics.paymentModeSplit.length === 0 ? (
              <div className="text-[12.5px] text-slate-400">No completed receipts recorded.</div>
            ) : (
              <div className="space-y-1.5 text-[13px]">
                {metrics.paymentModeSplit.map((pm) => (
                  <div key={pm.name} className="flex justify-between">
                    <span className="text-slate-600">{pm.name}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">{formatINR(pm.value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Invoices */}
        {canReadSales && (
          <div className={`${canReadProducts || canReadJobs ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden`}>
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-[16px] font-semibold text-slate-900">Recent Invoices</h2>
              <button
                type="button"
                onClick={() => navigate('sales')}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {isInitialLoading ? (
              <SkeletonTableRows rows={4} columns={5} />
            ) : recentSales.length === 0 ? (
              <div className="px-4 py-10 text-center text-[13.5px] text-slate-500">
                No invoices recorded in database yet.
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {recentSales.map((inv) => (
                    <div
                      key={inv.id}
                      onClick={() => navigate('sales', { viewInvoiceId: inv.id })}
                      className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[13px] font-semibold text-[#2563EB] truncate">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[13.5px] font-medium text-slate-900 truncate mt-0.5">
                          {inv.customerName}
                        </div>
                        <div className="text-[12px] text-slate-500 mt-0.5">{formatDate(inv.date)}</div>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="text-[14px] font-bold text-slate-900 tabular-nums">
                          {formatINR(inv.payInfo.grandTotal)}
                        </div>
                        <StatusText status={inv.payInfo.label} />
                        {inv.payInfo.balance > 0 && (
                          <div className="text-[11.5px] font-medium text-red-700 tabular-nums">
                            Due {formatINR(inv.payInfo.balance)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto erp-scrollbar">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                        <th className="px-4 py-3">Invoice</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Balance</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[13.5px]">
                      {recentSales.map((inv) => (
                        <tr
                          key={inv.id}
                          onClick={() => navigate('sales', { viewInvoiceId: inv.id })}
                          className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3 font-mono text-[13px] font-semibold text-[#2563EB] whitespace-nowrap">
                            {inv.invoiceNumber}
                          </td>
                          <td className="px-4 py-3 text-slate-800 font-medium truncate max-w-[180px]">{inv.customerName}</td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(inv.date)}</td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatINR(inv.payInfo.grandTotal)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-slate-600">
                            {inv.payInfo.balance > 0 ? (
                              <span className="text-red-700 font-semibold">{formatINR(inv.payInfo.balance)}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StatusText status={inv.payInfo.label} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Side Alerts: Low Stock + Active Service Jobs */}
        {(canReadProducts || canReadJobs) && (
          <div className={`${canReadSales ? 'lg:col-span-4' : 'lg:col-span-12'} space-y-5`}>
            {canReadProducts && (
              <div className="bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-slate-500" />
                    <h2 className="text-[15px] font-semibold text-slate-900">Low Stock Alerts</h2>
                  </div>
                  {can('inventory', 'view') && (
                    <button
                      type="button"
                      onClick={() => navigate('inventory')}
                      className="text-[12.5px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Inventory
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100">
                  {metrics.lowStockProducts.length === 0 ? (
                    <div className="px-4 py-6 text-[13px] text-slate-500 text-center">
                      All products are above reorder levels.
                    </div>
                  ) : (
                    metrics.lowStockProducts.slice(0, 4).map((p) => (
                      <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-slate-800 truncate">{p.name}</div>
                          <div className="text-[12px] text-slate-500 truncate">{p.variant} · Reorder at {p.reorderLevel}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[12px] font-semibold tabular-nums shrink-0 ${p.liveStock === 0
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-800'
                            }`}
                        >
                          {p.liveStock} left
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {canReadJobs && (
              <div className="bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-slate-500" />
                    <h2 className="text-[15px] font-semibold text-slate-900">Active Service Jobs</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('warranty')}
                    className="text-[12.5px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Service Desk
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {openJobs.length === 0 ? (
                    <div className="px-4 py-6 text-[13px] text-slate-500 text-center">
                      No pending repair or warranty jobs.
                    </div>
                  ) : (
                    openJobs.map((j) => (
                      <div key={j.id} className="px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-slate-800 truncate">{j.customerName}</div>
                          <div className="text-[12px] text-slate-500 truncate">{j.jobNumber} · {j.productName}</div>
                        </div>
                        <StatusText status={j.status} />
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick Module Launch Bar */}
      {(canCreateSales || canReadImei || (canCreatePayment && canReadCustomers) || canReadReports) && (
        <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center gap-2.5 text-[13px] text-slate-600">
          <span className="font-semibold text-slate-400 mr-1">Shortcuts:</span>
          {canCreateSales && (
            <button
              type="button"
              onClick={() => navigate('sales', 'new_pos')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer"
            >
              <ReceiptIndianRupee className="w-3.5 h-3.5" />
              Open POS Billing
            </button>
          )}
          {canReadImei && (
            <button
              type="button"
              onClick={() => navigate('inventory', 'imei')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer"
            >
              <Boxes className="w-3.5 h-3.5" />
              Lookup IMEI Serial
            </button>
          )}
          {canCreatePayment && canReadCustomers && (
            <button
              type="button"
              onClick={() => navigate('accounts')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer"
            >
              Record Customer Receipt
            </button>
          )}
          {canReadReports && (
            <button
              type="button"
              onClick={() => navigate('reports', 'gst')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer"
            >
              View GST Summary
            </button>
          )}
        </div>
      )}
    </div>
  );
}
