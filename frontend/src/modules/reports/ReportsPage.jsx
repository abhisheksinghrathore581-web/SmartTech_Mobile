import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, FileText, IndianRupee, RotateCcw, TrendingUp, ArrowUpRight, ArrowDownLeft, Scale } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatINR, formatMonthTooltipLabel, exportToCSV, round2 } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { SkeletonBlock } from '../../components/ui/Skeleton';

function extractApiError(err, fallback = 'Failed to load reports.') {
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message).join(' ');
  }
  return err?.message || fallback;
}

async function fetchAllPages(resourceApi, baseParams = {}) {
  const firstRes = await resourceApi.list({ limit: 100, page: 1, ...baseParams });
  const rows = Array.isArray(firstRes?.data) ? [...firstRes.data] : [];
  const totalPages = firstRes?.meta?.totalPages || 1;
  if (totalPages > 1) {
    const restResponses = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, idx) =>
        resourceApi.list({ limit: 100, page: idx + 2, ...baseParams })
      )
    );
    for (const res of restResponses) {
      if (Array.isArray(res?.data)) {
        rows.push(...res.data);
      }
    }
  }
  return rows;
}

function splitTaxByState(partyState, storeState, taxAmount) {
  const tax = round2(taxAmount || 0);
  const isInterState =
    Boolean(partyState) &&
    Boolean(storeState) &&
    String(partyState).trim().toLowerCase() !== String(storeState).trim().toLowerCase();

  if (isInterState) {
    return { isInterState: true, cgst: 0, sgst: 0, igst: tax, totalTax: tax };
  }
  const cgst = round2(tax / 2);
  const sgst = round2(tax - cgst);
  return { isInterState: false, cgst, sgst, igst: 0, totalTax: tax };
}

export function ReportsPage() {
  const { state: erpState, moduleSubIntent, clearIntent, can, hasPermission } = useERP();
  const [tab, setTab] = useState('sales');

  const canReadDashboard = hasPermission('dashboard', 'read');
  const canReadSales = hasPermission('sales', 'read');
  const canReadSalesReturns = hasPermission('sales_return', 'read');
  const canReadPurchases = hasPermission('purchase', 'read');
  const canReadPurchaseReturns = hasPermission('purchase_return', 'read');
  const canReadProducts = hasPermission('product', 'read');

  const [dashboard, setDashboard] = useState(null);
  const [sales, setSales] = useState([]);
  const [salesReturns, setSalesReturns] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [purchaseReturns, setPurchaseReturns] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadReportsData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [
        dashRes,
        saleRows,
        srRows,
        poRows,
        prRows,
        prodRows,
      ] = await Promise.all([
        canReadDashboard ? api.dashboard.get().catch(() => null) : Promise.resolve(null),
        canReadSales ? fetchAllPages(api.sales).catch(() => []) : Promise.resolve([]),
        canReadSalesReturns ? fetchAllPages(api.salesReturns).catch(() => []) : Promise.resolve([]),
        canReadPurchases ? fetchAllPages(api.purchases).catch(() => []) : Promise.resolve([]),
        canReadPurchaseReturns ? fetchAllPages(api.purchaseReturns).catch(() => []) : Promise.resolve([]),
        canReadProducts ? fetchAllPages(api.products).catch(() => []) : Promise.resolve([]),
      ]);

      setDashboard(dashRes?.data || null);
      setSales(saleRows);
      setSalesReturns(srRows);
      setPurchases(poRows);
      setPurchaseReturns(prRows);
      setProducts(prodRows);
    } catch (err) {
      setLoadError(extractApiError(err, 'Failed to load reports from database.'));
    } finally {
      setLoading(false);
    }
  }, [canReadDashboard, canReadSales, canReadSalesReturns, canReadPurchases, canReadPurchaseReturns, canReadProducts]);

  useEffect(() => {
    loadReportsData();
  }, [loadReportsData]);

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canReadSales) list.push({ key: 'sales', label: 'Sales Register' });
    if (canReadSales || canReadPurchases) list.push({ key: 'gst', label: 'GST Summary' });
    if (canReadDashboard) list.push({ key: 'pnl', label: 'Profit & Loss' });
    if (canReadProducts) list.push({ key: 'inventory', label: 'Inventory Valuation' });
    return list;
  }, [canReadSales, canReadPurchases, canReadDashboard, canReadProducts]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === tab)) {
      setTab(visibleTabs[0].key);
    }
  }, [visibleTabs, tab]);

  useEffect(() => {
    if (moduleSubIntent === 'gst') {
      if (canReadSales || canReadPurchases) {
        setTab('gst');
      }
      clearIntent();
    }
  }, [moduleSubIntent, canReadSales, canReadPurchases, clearIntent]);

  const storeState = dashboard?.tenant?.state || erpState?.tenant?.state || 'Gujarat';
  const financialYear = erpState?.settings?.financialYear || '2026-27';

  const metrics = dashboard?.metrics || {
    totalRevenue: 0,
    salesReturnTotal: 0,
    serviceRevenue: 0,
    serviceCost: 0,
    serviceProfit: 0,
    netSales: 0,
    outputGst: 0,
    inputGst: 0,
    grossProfit: 0,
    totalExpenses: 0,
    netProfit: 0,
    stockValue: 0,
    monthlyTrend: [],
  };

  const activeSales = useMemo(
    () => sales.filter((s) => ['completed', 'partially_returned', 'returned'].includes(s.status)),
    [sales]
  );

  const salesRows = useMemo(
    () =>
      activeSales.map((inv) => {
        const split = splitTaxByState(inv.customerState, storeState, inv.taxAmount);
        const taxable = round2(Math.max(0, (Number(inv.subtotal) || 0) - (Number(inv.discount) || 0)));
        return {
          id: String(inv._id),
          invoiceNumber: inv.invoiceNumber,
          date: inv.invoiceDate ? String(inv.invoiceDate).slice(0, 10) : '',
          customerName: inv.customerName || inv.customerId?.name || 'Walk-in Customer',
          regime: split.isInterState ? 'IGST' : 'CGST+SGST',
          taxable,
          cgst: split.cgst,
          sgst: split.sgst,
          igst: split.igst,
          total: round2(inv.grandTotal || 0),
        };
      }),
    [activeSales, storeState]
  );

  const gstSummary = useMemo(() => {
    const out = { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    const inp = { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };

    activeSales.forEach((s) => {
      const split = splitTaxByState(s.customerState, storeState, s.taxAmount);
      const taxable = Math.max(0, round2((Number(s.subtotal) || 0) - (Number(s.discount) || 0)));
      out.taxable = round2(out.taxable + taxable);
      out.cgst = round2(out.cgst + split.cgst);
      out.sgst = round2(out.sgst + split.sgst);
      out.igst = round2(out.igst + split.igst);
      out.total = round2(out.total + split.totalTax);
    });

    salesReturns
      .filter((sr) => sr.status !== 'cancelled')
      .forEach((sr) => {
        const split = splitTaxByState(sr.customerState, storeState, sr.taxAmount);
        out.taxable = round2(out.taxable - (Number(sr.subtotal) || 0));
        out.cgst = round2(out.cgst - split.cgst);
        out.sgst = round2(out.sgst - split.sgst);
        out.igst = round2(out.igst - split.igst);
        out.total = round2(out.total - split.totalTax);
      });

    purchases
      .filter((p) => ['received', 'partially_returned', 'returned'].includes(p.status))
      .forEach((p) => {
        const split = splitTaxByState(p.supplierState, storeState, p.taxAmount);
        const taxable = Math.max(0, round2((Number(p.subtotal) || 0) - (Number(p.discount) || 0)));
        inp.taxable = round2(inp.taxable + taxable);
        inp.cgst = round2(inp.cgst + split.cgst);
        inp.sgst = round2(inp.sgst + split.sgst);
        inp.igst = round2(inp.igst + split.igst);
        inp.total = round2(inp.total + split.totalTax);
      });

    purchaseReturns
      .filter((pr) => pr.status !== 'cancelled')
      .forEach((pr) => {
        const split = splitTaxByState(pr.supplierState, storeState, pr.taxAmount);
        inp.taxable = round2(inp.taxable - (Number(pr.subtotal) || 0));
        inp.cgst = round2(inp.cgst - split.cgst);
        inp.sgst = round2(inp.sgst - split.sgst);
        inp.igst = round2(inp.igst - split.igst);
        inp.total = round2(inp.total - split.totalTax);
      });

    return { out, inp, net: round2(out.total - inp.total) };
  }, [activeSales, salesReturns, purchases, purchaseReturns, storeState]);

  const inventoryRows = useMemo(
    () =>
      products.map((p) => {
        const qty = Math.max(0, Number(p.currentStock) || 0);
        const cost = Number(p.purchasePrice) || 0;
        const sell = Number(p.sellingPrice) || 0;
        return {
          id: String(p._id),
          name: p.name,
          variant: p.variant || '',
          sku: p.sku,
          qty,
          cost,
          costValue: round2(qty * cost),
          retailValue: round2(qty * sell),
        };
      }),
    [products]
  );

  const liveStockValue = useMemo(
    () => round2(inventoryRows.reduce((sum, r) => sum + r.costValue, 0)),
    [inventoryRows]
  );

  const exportCurrent = () => {
    if (tab === 'sales') {
      exportToCSV(
        'smarttech-sales-report',
        ['Invoice', 'Date', 'Customer', 'Regime', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total'],
        salesRows.map((r) => [r.invoiceNumber, r.date, r.customerName, r.regime, r.taxable, r.cgst, r.sgst, r.igst, r.total])
      );
    } else if (tab === 'inventory') {
      exportToCSV(
        'smarttech-inventory-valuation',
        ['SKU', 'Product', 'Variant', 'Qty', 'Cost', 'Cost Valuation', 'Retail Valuation'],
        inventoryRows.map((r) => [r.sku, r.name, r.variant, r.qty, r.cost, r.costValue, r.retailValue])
      );
    } else if (tab === 'gst') {
      exportToCSV(
        'smarttech-gst-summary',
        ['Type', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST'],
        [
          ['Output GST (Sales)', gstSummary.out.taxable, gstSummary.out.cgst, gstSummary.out.sgst, gstSummary.out.igst, gstSummary.out.total],
          ['Input GST (Purchases)', gstSummary.inp.taxable, gstSummary.inp.cgst, gstSummary.inp.sgst, gstSummary.inp.igst, gstSummary.inp.total],
          ['Net Payable', '', '', '', '', gstSummary.net],
        ]
      );
    }
  };

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        subtitle={`Live financial, GST (GSTR-1/3B style), Profit & Loss, and stock valuation reports · FY ${financialYear}`}
        tabs={visibleTabs}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadReportsData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {can('reports', 'export') && tab !== 'pnl' && visibleTabs.length > 0 && (
              <button
                type="button"
                onClick={exportCurrent}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
          </div>
        }
      />

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadReportsData}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {tab === 'sales' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Confirmed Invoices"
              value={String(salesRows.length)}
              subtext="Active GST bills"
              icon={FileText}
              tone="primary"
              loading={loading && salesRows.length === 0}
            />
            <StatCard
              label="Gross Billed Sales"
              value={formatINR(metrics.totalRevenue)}
              subtext="Incl. GST"
              icon={IndianRupee}
              tone="info"
              loading={loading && salesRows.length === 0}
            />
            <StatCard
              label="Sales Returns"
              value={formatINR(metrics.salesReturnTotal)}
              subtext="Credit notes issued"
              icon={RotateCcw}
              tone="warning"
              loading={loading && salesRows.length === 0}
            />
            <StatCard
              label="Net Sales"
              value={formatINR(metrics.netSales)}
              subtext="After returns"
              icon={TrendingUp}
              tone="success"
              loading={loading && salesRows.length === 0}
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-4 sm:p-5">
            <h2 className="text-[15.5px] font-semibold text-slate-900 mb-3">Monthly Revenue Performance</h2>
            <div className="h-[220px] sm:h-[260px]">
              {loading && !(metrics.monthlyTrend?.length > 0) ? (
                <div className="h-full flex flex-col justify-end gap-3 pt-4">
                  <SkeletonBlock className="h-full w-full rounded-lg" />
                </div>
              ) : metrics.monthlyTrend?.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.monthlyTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11.5, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                      labelFormatter={formatMonthTooltipLabel}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '10px',
                        boxShadow: '0 8px 20px -4px rgb(15 23 42 / 0.1)',
                        fontSize: '12.5px',
                      }}
                      formatter={(v) => [formatINR(v), 'Sales']}
                    />
                    <Bar dataKey="sales" name="Sales" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-[13.5px] text-slate-400">
                  No confirmed sales data recorded yet.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
            <div className="md:hidden divide-y divide-slate-100 tabular-nums">
              {salesRows.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13.5px] text-slate-500">
                  {loading ? 'Loading confirmed sales invoices...' : 'No confirmed sales invoices found.'}
                </div>
              ) : (
                salesRows.map((r) => (
                  <div key={r.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-[12.5px] font-semibold text-[#2563EB]">{r.invoiceNumber}</div>
                        <div className="text-[13.5px] font-medium text-slate-900">{r.customerName}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[14px] font-bold text-slate-900">{formatINR(r.total)}</div>
                        <div className="text-[11.5px] text-slate-500">{formatDate(r.date)}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] text-slate-600 pt-1">
                      <span>{r.regime} · Taxable: {formatINR(r.taxable)}</span>
                      <span>
                        GST: {formatINR(round2(r.cgst + r.sgst + r.igst))}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Regime</th>
                    <th className="px-4 py-3 text-right">Taxable</th>
                    <th className="px-4 py-3 text-right">CGST</th>
                    <th className="px-4 py-3 text-right">SGST</th>
                    <th className="px-4 py-3 text-right">IGST</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {salesRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        {loading ? 'Loading confirmed sales invoices...' : 'No confirmed sales invoices found.'}
                      </td>
                    </tr>
                  ) : (
                    salesRows.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-mono text-[12.5px] font-semibold text-[#2563EB]">{r.invoiceNumber}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDate(r.date)}</td>
                        <td className="px-4 py-3 text-slate-900">{r.customerName}</td>
                        <td className="px-4 py-3 text-[12.5px] text-slate-600">{r.regime}</td>
                        <td className="px-4 py-3 text-right">{formatINR(r.taxable)}</td>
                        <td className="px-4 py-3 text-right">{formatINR(r.cgst)}</td>
                        <td className="px-4 py-3 text-right">{formatINR(r.sgst)}</td>
                        <td className="px-4 py-3 text-right">{formatINR(r.igst)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatINR(r.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'gst' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard
              label="Output GST (Collected on Sales)"
              value={formatINR(gstSummary.out.total, true)}
              subtext={`Taxable base: ${formatINR(gstSummary.out.taxable)}`}
              icon={ArrowUpRight}
              tone="primary"
              loading={loading && salesRows.length === 0}
            />
            <StatCard
              label="Input GST Credit (Purchases)"
              value={formatINR(gstSummary.inp.total, true)}
              subtext={`Taxable base: ${formatINR(gstSummary.inp.taxable)}`}
              icon={ArrowDownLeft}
              tone="success"
              loading={loading && salesRows.length === 0}
            />
            <StatCard
              label={gstSummary.net >= 0 ? 'Net GST Payable' : 'Net ITC Carry Forward'}
              value={formatINR(Math.abs(gstSummary.net), true)}
              subtext="Output GST minus Input GST"
              icon={Scale}
              tone={gstSummary.net >= 0 ? 'warning' : 'info'}
              loading={loading && salesRows.length === 0}
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-[15px] text-slate-900 bg-slate-50/50">
              Tax Head Breakdown (GSTR-3B Summary Style)
            </div>
            <div className="md:hidden divide-y divide-slate-100 tabular-nums text-[13px]">
              {[
                { label: 'Outward Supplies (Sales)', row: gstSummary.out, accent: 'text-slate-900' },
                { label: 'Inward Supplies (Purchases)', row: gstSummary.inp, accent: 'text-emerald-700' },
              ].map((item) => (
                <div key={item.label} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{item.label}</span>
                    <span className={`font-bold ${item.accent}`}>{formatINR(item.row.total, true)}</span>
                  </div>
                  <div className="text-[12px] text-slate-600">
                    Taxable: {formatINR(item.row.taxable, true)}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[12px] text-slate-500 pt-1">
                    <div>CGST: {formatINR(item.row.cgst, true)}</div>
                    <div>SGST: {formatINR(item.row.sgst, true)}</div>
                    <div>IGST: {formatINR(item.row.igst, true)}</div>
                  </div>
                </div>
              ))}
              <div className="p-4 bg-slate-50 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">Net Tax Position (Out - In)</span>
                  <span className="font-bold text-[#2563EB]">{formatINR(gstSummary.net, true)}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[12px] text-slate-600">
                  <div>CGST: {formatINR(gstSummary.out.cgst - gstSummary.inp.cgst, true)}</div>
                  <div>SGST: {formatINR(gstSummary.out.sgst - gstSummary.inp.sgst, true)}</div>
                  <div>IGST: {formatINR(gstSummary.out.igst - gstSummary.inp.igst, true)}</div>
                </div>
              </div>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Particulars</th>
                    <th className="px-5 py-3 text-right">Taxable Value</th>
                    <th className="px-5 py-3 text-right">CGST</th>
                    <th className="px-5 py-3 text-right">SGST</th>
                    <th className="px-5 py-3 text-right">IGST</th>
                    <th className="px-5 py-3 text-right">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  <tr className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-slate-900">Outward Supplies (Sales net of returns)</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.taxable, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.cgst, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.sgst, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.igst, true)}</td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900">{formatINR(gstSummary.out.total, true)}</td>
                  </tr>
                  <tr className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-slate-900">Inward Supplies (Purchases net of returns)</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.inp.taxable, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.inp.cgst, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.inp.sgst, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.inp.igst, true)}</td>
                    <td className="px-5 py-3.5 text-right font-semibold text-emerald-700">{formatINR(gstSummary.inp.total, true)}</td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold">
                    <td className="px-5 py-3.5 text-slate-900">Net Tax Position (Out - In)</td>
                    <td className="px-5 py-3.5 text-right">—</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.cgst - gstSummary.inp.cgst, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.sgst - gstSummary.inp.sgst, true)}</td>
                    <td className="px-5 py-3.5 text-right">{formatINR(gstSummary.out.igst - gstSummary.inp.igst, true)}</td>
                    <td className="px-5 py-3.5 text-right text-[#2563EB]">{formatINR(gstSummary.net, true)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'pnl' && (
        <div className="max-w-2xl bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/50">
            <h2 className="text-[15.5px] font-semibold text-slate-900">Profit &amp; Loss Summary</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">Derived from confirmed invoices, cost of goods sold, and logged expenses in MongoDB</p>
          </div>
          <div className="divide-y divide-slate-100 text-[13.5px] tabular-nums">
            <div className="px-5 py-3.5 flex justify-between gap-4">
              <span className="text-slate-700">Gross Sales Revenue (Incl. GST)</span>
              <span className="font-medium text-slate-900 shrink-0">{formatINR(metrics.totalRevenue)}</span>
            </div>
            <div className="px-5 py-3.5 flex justify-between gap-4">
              <span className="text-slate-700">Less: Sales Returns</span>
              <span className="text-slate-700 shrink-0">- {formatINR(metrics.salesReturnTotal)}</span>
            </div>
            <div className="px-5 py-3.5 flex justify-between gap-4">
              <span className="text-slate-700">Less: Output GST Collected</span>
              <span className="text-slate-700 shrink-0">- {formatINR(metrics.outputGst)}</span>
            </div>
            <div className="px-5 py-3.5 flex justify-between gap-4 bg-slate-50/70 font-semibold">
              <span className="text-slate-900">Net Product Sales Revenue (Excl. GST)</span>
              <span className="text-slate-900 shrink-0">
                {formatINR(round2((metrics.netSales || 0) - (metrics.serviceRevenue || 0) - (metrics.outputGst || 0)))}
              </span>
            </div>
            <div className="px-5 py-3.5 flex justify-between gap-4">
              <span className="text-slate-700">Estimated Cost of Goods Sold (COGS)</span>
              <span className="text-slate-700 shrink-0">
                - {formatINR(round2((metrics.netSales || 0) - (metrics.serviceRevenue || 0) - (metrics.outputGst || 0) + (metrics.serviceProfit || 0) - (metrics.grossProfit || 0)))}
              </span>
            </div>
            {((metrics.serviceRevenue || 0) > 0 || (metrics.serviceCost || 0) > 0) && (
              <>
                <div className="px-5 py-3.5 flex justify-between gap-4">
                  <span className="text-slate-700">Mobile Repair &amp; Service Revenue (Delivered)</span>
                  <span className="font-medium text-emerald-700 shrink-0">+ {formatINR(metrics.serviceRevenue || 0)}</span>
                </div>
                <div className="px-5 py-3.5 flex justify-between gap-4">
                  <span className="text-slate-700">Less: Repair Parts / Shop Cost</span>
                  <span className="text-slate-700 shrink-0">- {formatINR(metrics.serviceCost || 0)}</span>
                </div>
                <div className="px-5 py-3.5 flex justify-between gap-4 bg-emerald-50/50 font-semibold text-emerald-800">
                  <span>Net Repair &amp; Service Profit</span>
                  <span className="shrink-0">{formatINR(metrics.serviceProfit || 0)}</span>
                </div>
              </>
            )}
            <div className="px-5 py-3.5 flex justify-between gap-4 bg-blue-50/50 font-semibold text-[#2563EB]">
              <span>Gross Profit</span>
              <span className="shrink-0">{formatINR(metrics.grossProfit)}</span>
            </div>
            <div className="px-5 py-3.5 flex justify-between gap-4">
              <span className="text-slate-700">Operating Expenses (Rent, Salaries, Utilities, etc.)</span>
              <span className="text-red-700 shrink-0">- {formatINR(metrics.totalExpenses)}</span>
            </div>
            <div className="px-5 py-4 flex justify-between gap-4 bg-slate-900 text-white text-[15.5px] font-semibold">
              <span>Net Profit / (Loss)</span>
              <span className="shrink-0">{formatINR(metrics.netProfit)}</span>
            </div>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
            <h2 className="text-[15px] font-semibold text-slate-900">Inventory Valuation Report</h2>
            <span className="text-[13.5px] font-semibold text-slate-900 tabular-nums">
              Total Cost Value: {formatINR(liveStockValue)}
            </span>
          </div>
          <div className="md:hidden divide-y divide-slate-100 tabular-nums">
            {inventoryRows.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13.5px] text-slate-500">
                {loading ? 'Loading inventory valuation...' : 'No products found in catalog.'}
              </div>
            ) : (
              inventoryRows.map((r) => (
                <div key={r.id} className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-slate-900 truncate">{r.name}</div>
                      <div className="text-[11.5px] text-slate-500">
                        <span className="font-mono">{r.sku}</span> · {r.variant || 'Standard'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[14px] font-bold text-slate-900">{formatINR(r.costValue)}</div>
                      <div className="text-[11.5px] text-slate-500">Qty: {r.qty}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-slate-600 pt-1">
                    <span>Unit Cost: {formatINR(r.cost)}</span>
                    <span>Retail Est.: {formatINR(r.retailValue)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Unit Cost</th>
                  <th className="px-4 py-3 text-right">Cost Value</th>
                  <th className="px-4 py-3 text-right">Est. Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {inventoryRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      {loading ? 'Loading inventory valuation...' : 'No products found in catalog.'}
                    </td>
                  </tr>
                ) : (
                  inventoryRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-mono text-[12.5px] text-slate-600">{r.sku}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{r.name}</div>
                        <div className="text-[11.5px] text-slate-500">{r.variant || 'Standard'}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">{r.qty}</td>
                      <td className="px-4 py-3 text-right">{formatINR(r.cost)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatINR(r.costValue)}</td>
                      <td className="px-4 py-3 text-right text-slate-700">{formatINR(r.retailValue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
