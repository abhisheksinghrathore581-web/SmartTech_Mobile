import { useState, useMemo, useEffect } from 'react';
import { Download } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { useERP } from '../../context/ERPContext';
import {
  computeDashboardMetrics,
  getInvoiceTotals,
  getProductLiveStock,
  getPurchaseTotals,
} from '../../services/erpCalculations';
import { formatDate, formatINR, exportToCSV, round2 } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';

export function ReportsPage() {
  const { state, moduleSubIntent, clearIntent, can } = useERP();
  const [tab, setTab] = useState('sales');

  useEffect(() => {
    if (moduleSubIntent === 'gst') {
      setTab('gst');
      clearIntent();
    }
  }, [moduleSubIntent]);

  const metrics = useMemo(() => computeDashboardMetrics(state), [state]);

  const salesRows = useMemo(
    () =>
      state.sales
        .filter((s) => s.status === 'confirmed')
        .map((inv) => {
          const t = getInvoiceTotals(inv, state.settings);
          return {
            invoiceNumber: inv.invoiceNumber,
            date: inv.date,
            customerName: inv.customerName,
            regime: t.isInterState ? 'IGST' : 'CGST+SGST',
            taxable: t.taxableTotal,
            cgst: t.cgstTotal,
            sgst: t.sgstTotal,
            igst: t.igstTotal,
            total: t.grandTotal,
          };
        }),
    [state.sales, state.settings]
  );

  const gstSummary = useMemo(() => {
    const out = { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    const inp = { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };

    state.sales
      .filter((s) => s.status === 'confirmed')
      .forEach((s) => {
        const t = getInvoiceTotals(s, state.settings);
        out.taxable = round2(out.taxable + t.taxableTotal);
        out.cgst = round2(out.cgst + t.cgstTotal);
        out.sgst = round2(out.sgst + t.sgstTotal);
        out.igst = round2(out.igst + t.igstTotal);
        out.total = round2(out.total + t.taxTotal);
      });

    state.purchases
      .filter((p) => p.status === 'confirmed')
      .forEach((p) => {
        const t = getPurchaseTotals(p, state.settings);
        inp.taxable = round2(inp.taxable + t.taxableTotal);
        inp.cgst = round2(inp.cgst + t.cgstTotal);
        inp.sgst = round2(inp.sgst + t.sgstTotal);
        inp.igst = round2(inp.igst + t.igstTotal);
        inp.total = round2(inp.total + t.taxTotal);
      });

    return { out, inp, net: round2(out.total - inp.total) };
  }, [state.sales, state.purchases, state.settings]);

  const inventoryRows = useMemo(
    () =>
      state.products.map((p) => {
        const qty = getProductLiveStock(p, state.imeis);
        return {
          name: p.name,
          variant: p.variant,
          sku: p.sku,
          qty,
          cost: p.purchasePrice,
          costValue: round2(qty * p.purchasePrice),
          retailValue: round2(qty * p.sellingPrice),
        };
      }),
    [state.products, state.imeis]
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
        subtitle={`Live financial, GST (GSTR-1/3B style), Profit & Loss, and stock valuation reports · FY ${state.settings.financialYear}`}
        tabs={[
          { key: 'sales', label: 'Sales Register' },
          { key: 'gst', label: 'GST Summary' },
          { key: 'pnl', label: 'Profit & Loss' },
          { key: 'inventory', label: 'Inventory Valuation' },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          can('reports', 'export') &&
          tab !== 'pnl' && (
            <button
              type="button"
              onClick={exportCurrent}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )
        }
      />

      {tab === 'sales' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard label="Confirmed Invoices" value={String(salesRows.length)} subtext="Active GST bills" />
            <StatCard label="Gross Billed Sales" value={formatINR(metrics.totalRevenue)} subtext="Incl. GST" />
            <StatCard label="Sales Returns" value={formatINR(metrics.salesReturnTotal)} subtext="Credit notes issued" />
            <StatCard label="Net Sales" value={formatINR(metrics.netSales)} subtext="After returns" />
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-[14.5px] font-semibold text-slate-900 mb-3">Monthly Revenue Performance</h2>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11.5, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Bar dataKey="sales" name="Sales" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Invoice</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Regime</th>
                    <th className="px-4 py-2.5 text-right">Taxable</th>
                    <th className="px-4 py-2.5 text-right">CGST</th>
                    <th className="px-4 py-2.5 text-right">SGST</th>
                    <th className="px-4 py-2.5 text-right">IGST</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {salesRows.map((r) => (
                    <tr key={r.invoiceNumber}>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-[#1D4ED8]">{r.invoiceNumber}</td>
                      <td className="px-4 py-2.5 text-slate-600">{formatDate(r.date)}</td>
                      <td className="px-4 py-2.5 text-slate-900">{r.customerName}</td>
                      <td className="px-4 py-2.5 text-[12px] text-slate-600">{r.regime}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(r.taxable)}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(r.cgst)}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(r.sgst)}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(r.igst)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900">{formatINR(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'gst' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <StatCard label="Output GST (Collected on Sales)" value={formatINR(gstSummary.out.total, true)} subtext={`Taxable base: ${formatINR(gstSummary.out.taxable)}`} />
            <StatCard label="Input GST Credit (Purchases)" value={formatINR(gstSummary.inp.total, true)} subtext={`Taxable base: ${formatINR(gstSummary.inp.taxable)}`} />
            <StatCard
              label={gstSummary.net >= 0 ? 'Net GST Payable' : 'Net ITC Carry Forward'}
              value={formatINR(Math.abs(gstSummary.net), true)}
              subtext="Output GST minus Input GST"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-[14.5px] text-slate-900">
              Tax Head Breakdown (GSTR-3B Summary Style)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-2.5">Particulars</th>
                    <th className="px-5 py-2.5 text-right">Taxable Value</th>
                    <th className="px-5 py-2.5 text-right">CGST</th>
                    <th className="px-5 py-2.5 text-right">SGST</th>
                    <th className="px-5 py-2.5 text-right">IGST</th>
                    <th className="px-5 py-2.5 text-right">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  <tr>
                    <td className="px-5 py-3 font-medium text-slate-900">Outward Supplies (Sales)</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.taxable, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.cgst, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.sgst, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.igst, true)}</td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">{formatINR(gstSummary.out.total, true)}</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-slate-900">Inward Supplies (Purchases / ITC)</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.inp.taxable, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.inp.cgst, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.inp.sgst, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.inp.igst, true)}</td>
                    <td className="px-5 py-3 text-right font-semibold text-emerald-700">{formatINR(gstSummary.inp.total, true)}</td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold">
                    <td className="px-5 py-3 text-slate-900">Net Tax Position (Out - In)</td>
                    <td className="px-5 py-3 text-right">—</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.cgst - gstSummary.inp.cgst, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.sgst - gstSummary.inp.sgst, true)}</td>
                    <td className="px-5 py-3 text-right">{formatINR(gstSummary.out.igst - gstSummary.inp.igst, true)}</td>
                    <td className="px-5 py-3 text-right text-[#1D4ED8]">{formatINR(gstSummary.net, true)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'pnl' && (
        <div className="max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-[15px] font-semibold text-slate-900">Profit &amp; Loss Summary</h2>
            <p className="text-[12px] text-slate-500">Derived from confirmed invoices, cost of goods sold, and logged expenses</p>
          </div>
          <div className="divide-y divide-slate-100 text-[13.5px] tabular-nums">
            <div className="px-5 py-3 flex justify-between">
              <span className="text-slate-700">Gross Sales Revenue (Incl. GST)</span>
              <span className="font-medium text-slate-900">{formatINR(metrics.totalRevenue)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <span className="text-slate-700">Less: Sales Returns</span>
              <span className="text-slate-700">- {formatINR(metrics.salesReturnTotal)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <span className="text-slate-700">Less: Output GST Collected</span>
              <span className="text-slate-700">- {formatINR(metrics.outputGst)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between bg-slate-50/70 font-semibold">
              <span className="text-slate-900">Net Sales Revenue (Excl. GST)</span>
              <span className="text-slate-900">{formatINR(metrics.netSales - metrics.outputGst)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <span className="text-slate-700">Estimated Cost of Goods Sold (COGS)</span>
              <span className="text-slate-700">- {formatINR(metrics.netSales - metrics.outputGst - metrics.grossProfit)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between bg-blue-50/50 font-semibold text-[#1D4ED8]">
              <span>Gross Profit</span>
              <span>{formatINR(metrics.grossProfit)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <span className="text-slate-700">Operating Expenses (Rent, Salaries, Utilities, etc.)</span>
              <span className="text-red-700">- {formatINR(metrics.totalExpenses)}</span>
            </div>
            <div className="px-5 py-4 flex justify-between bg-slate-900 text-white text-[15px] font-semibold">
              <span>Net Profit / (Loss)</span>
              <span>{formatINR(metrics.netProfit)}</span>
            </div>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-[14.5px] font-semibold text-slate-900">Inventory Valuation Report</h2>
            <span className="text-[13px] font-semibold text-slate-900 tabular-nums">
              Total Cost Value: {formatINR(metrics.stockValue)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Unit Cost</th>
                  <th className="px-4 py-2.5 text-right">Cost Value</th>
                  <th className="px-4 py-2.5 text-right">Est. Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {inventoryRows.map((r) => (
                  <tr key={r.sku}>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-slate-600">{r.sku}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{r.name}</div>
                      <div className="text-[11px] text-slate-500">{r.variant}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium">{r.qty}</td>
                    <td className="px-4 py-2.5 text-right">{formatINR(r.cost)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900">{formatINR(r.costValue)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-700">{formatINR(r.retailValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
