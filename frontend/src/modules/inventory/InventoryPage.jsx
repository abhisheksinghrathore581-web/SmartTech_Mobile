import { useState, useMemo, useEffect } from 'react';
import { SlidersHorizontal, Download } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { getProductLiveStock } from '../../services/erpCalculations';
import { formatDate, formatINR, exportToCSV } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';

export function InventoryPage() {
  const { state, moduleSubIntent, clearIntent, can, adjustAccessoryStock } = useERP();
  const [tab, setTab] = useState('stock');
  const [adjustProd, setAdjustProd] = useState(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('Physical count reconciliation');

  useEffect(() => {
    if (moduleSubIntent === 'imei') {
      setTab('imei');
      clearIntent();
    }
  }, [moduleSubIntent]);

  const brandMap = useMemo(() => new Map(state.brands.map((b) => [b.id, b.name])), [state.brands]);
  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c.name])), [state.categories]);

  const stockRows = useMemo(
    () =>
      state.products.map((p) => {
        const liveStock = getProductLiveStock(p, state.imeis);
        const value = liveStock * (Number(p.purchasePrice) || 0);
        const status = liveStock === 0 ? 'out_of_stock' : liveStock <= (Number(p.reorderLevel) || 0) ? 'low_stock' : 'in_stock';
        return {
          ...p,
          brandName: brandMap.get(p.brandId) || '-',
          categoryName: catMap.get(p.categoryId) || '-',
          liveStock,
          value,
          stockStatus: status,
        };
      }),
    [state.products, state.imeis, brandMap, catMap]
  );

  const lowStockRows = useMemo(
    () => stockRows.filter((r) => r.liveStock <= (Number(r.reorderLevel) || 0)),
    [stockRows]
  );

  const totalUnits = stockRows.reduce((a, r) => a + r.liveStock, 0);
  const totalValue = stockRows.reduce((a, r) => a + r.value, 0);
  const imeisInStock = state.imeis.filter((i) => i.status === 'in_stock').length;

  const handleAdjustSubmit = (e) => {
    e.preventDefault();
    if (!adjustProd || !Number(adjDelta)) return;
    adjustAccessoryStock({ productId: adjustProd.id, delta: Number(adjDelta), reason: adjReason });
    setAdjustProd(null);
    setAdjDelta('');
  };

  const exportStockCSV = () => {
    exportToCSV(
      'smarttech-inventory-stock',
      ['SKU', 'Product', 'Variant', 'Brand', 'Category', 'Tracking', 'Qty', 'Cost Price', 'Stock Value', 'Status'],
      stockRows.map((r) => [
        r.sku,
        r.name,
        r.variant,
        r.brandName,
        r.categoryName,
        r.trackImei ? 'IMEI' : 'Quantity',
        r.liveStock,
        r.purchasePrice,
        r.value,
        r.stockStatus,
      ])
    );
  };

  return (
    <div>
      <PageHeader
        title="Inventory Management"
        subtitle="Real-time SKU stock counts and individual 15-digit IMEI lifecycle tracking"
        tabs={[
          { key: 'stock', label: 'Stock Summary', count: stockRows.length },
          { key: 'imei', label: 'IMEI Serial Registry', count: state.imeis.length },
          { key: 'low', label: 'Low Stock Alerts', count: lowStockRows.length },
          { key: 'adjustments', label: 'Adjustment Log', count: (state.stockAdjustments || []).length },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <button
            type="button"
            onClick={exportStockCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Stock CSV
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <StatCard label="Stock Valuation (Cost)" value={formatINR(totalValue)} subtext="Across active catalog" />
        <StatCard label="Total Units Available" value={String(totalUnits)} subtext="Phones + Accessories" />
        <StatCard label="IMEIs In Stock" value={String(imeisInStock)} subtext={`${state.imeis.filter((i) => i.status === 'sold').length} sold`} />
        <StatCard label="Reorder Alerts" value={String(lowStockRows.length)} subtext="At or below threshold" onClick={() => setTab('low')} />
      </div>

      {tab === 'stock' && (
        <DataTable
          data={stockRows}
          searchPlaceholder="Search SKU, product, brand..."
          searchKeys={['name', 'sku', 'variant', 'brandName', 'categoryName']}
          filters={[
            {
              key: 'categoryId',
              label: 'Category',
              options: state.categories.map((c) => ({ value: c.id, label: c.name })),
            },
            {
              key: 'stockStatus',
              label: 'Status',
              options: [
                { value: 'in_stock', label: 'In Stock' },
                { value: 'low_stock', label: 'Low Stock' },
                { value: 'out_of_stock', label: 'Out of Stock' },
              ],
            },
          ]}
          columns={[
            {
              key: 'name',
              label: 'Product',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.name}</div>
                  <div className="text-[11.5px] text-slate-500">
                    {r.variant} · <span className="font-mono">{r.sku}</span>
                  </div>
                </div>
              ),
            },
            { key: 'brandName', label: 'Brand' },
            { key: 'trackImei', label: 'Mode', render: (r) => (r.trackImei ? 'IMEI Serial' : 'Quantity') },
            {
              key: 'liveStock',
              label: 'Available',
              align: 'right',
              render: (r) => <span className="font-semibold text-slate-900">{r.liveStock}</span>,
            },
            { key: 'reorderLevel', label: 'Reorder', align: 'right' },
            { key: 'value', label: 'Valuation', align: 'right', render: (r) => formatINR(r.value) },
            { key: 'stockStatus', label: 'Status', render: (r) => <StatusText status={r.stockStatus} /> },
            {
              key: 'actions',
              label: 'Adjust',
              sortable: false,
              align: 'right',
              render: (r) =>
                !r.trackImei && can('inventory', 'adjust') ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustProd(r);
                      setAdjDelta('');
                      setAdjReason('Physical count reconciliation');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#1D4ED8] hover:bg-blue-50 rounded cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Adjust
                  </button>
                ) : (
                  <span className="text-[11.5px] text-slate-400">Via PO/Bill</span>
                ),
            },
          ]}
        />
      )}

      {tab === 'imei' && (
        <DataTable
          data={state.imeis}
          searchPlaceholder="Scan or search 15-digit IMEI, product, invoice, customer..."
          searchKeys={['imei', 'productName', 'variant', 'purchaseNumber', 'invoiceNumber', 'customerName', 'supplierName']}
          filters={[
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'in_stock', label: 'In Stock' },
                { value: 'sold', label: 'Sold' },
                { value: 'warranty_hold', label: 'Warranty Hold' },
                { value: 'returned_to_supplier', label: 'Returned to Supplier' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
          ]}
          columns={[
            { key: 'imei', label: 'IMEI / Serial Number', cellClassName: 'font-mono text-[12.5px] font-medium text-slate-900' },
            {
              key: 'productName',
              label: 'Model',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.productName}</div>
                  <div className="text-[11.5px] text-slate-500">{r.variant}</div>
                </div>
              ),
            },
            {
              key: 'purchaseNumber',
              label: 'Purchase In',
              render: (r) => (
                <div className="text-[12px]">
                  <div className="font-mono text-slate-800">{r.purchaseNumber}</div>
                  <div className="text-slate-500">{formatDate(r.purchaseDate)}</div>
                </div>
              ),
            },
            {
              key: 'invoiceNumber',
              label: 'Sold Out',
              render: (r) =>
                r.invoiceNumber ? (
                  <div className="text-[12px]">
                    <div className="font-mono text-[#1D4ED8]">{r.invoiceNumber}</div>
                    <div className="text-slate-500">{r.customerName}</div>
                  </div>
                ) : (
                  <span className="text-slate-400">—</span>
                ),
            },
            {
              key: 'warrantyExpiry',
              label: 'Warranty Till',
              render: (r) => (r.warrantyExpiry ? formatDate(r.warrantyExpiry) : '—'),
            },
            { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
          ]}
        />
      )}

      {tab === 'low' && (
        <DataTable
          data={lowStockRows}
          searchPlaceholder="Search low stock items..."
          searchKeys={['name', 'sku', 'brandName']}
          emptyTitle="Healthy inventory levels"
          emptyDescription="No products are currently at or below their reorder level."
          columns={[
            { key: 'name', label: 'Product', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'variant', label: 'Variant' },
            { key: 'brandName', label: 'Brand' },
            { key: 'liveStock', label: 'Available', align: 'right', render: (r) => <span className="font-semibold text-red-700">{r.liveStock}</span> },
            { key: 'reorderLevel', label: 'Reorder At', align: 'right' },
            { key: 'stockStatus', label: 'Alert', render: (r) => <StatusText status={r.stockStatus} /> },
          ]}
        />
      )}

      {tab === 'adjustments' && (
        <DataTable
          data={state.stockAdjustments || []}
          searchPlaceholder="Search adjustment logs..."
          searchKeys={['productName', 'reason', 'user']}
          emptyTitle="No manual stock adjustments"
          emptyDescription="Quantity reconciliations for accessories will appear here."
          columns={[
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'productName', label: 'Product', render: (r) => <span className="font-medium text-slate-900">{r.productName}</span> },
            { key: 'previousQty', label: 'Previous', align: 'right' },
            {
              key: 'delta',
              label: 'Change',
              align: 'right',
              render: (r) => (
                <span className={r.delta >= 0 ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                  {r.delta >= 0 ? `+${r.delta}` : r.delta}
                </span>
              ),
            },
            { key: 'newQty', label: 'New Qty', align: 'right' },
            { key: 'reason', label: 'Reason' },
            { key: 'user', label: 'By' },
          ]}
        />
      )}

      <Modal
        open={Boolean(adjustProd)}
        onClose={() => setAdjustProd(null)}
        title={`Adjust Accessory Stock · ${adjustProd?.name || ''}`}
        subtitle={`Current quantity: ${adjustProd?.liveStock ?? 0}. Use negative value to deduct (e.g. -2 for damaged unit).`}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setAdjustProd(null)} className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="adj-form" className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer">
              Apply Adjustment
            </button>
          </>
        }
      >
        <form id="adj-form" onSubmit={handleAdjustSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Quantity Change (+ or -)</label>
            <input
              type="number"
              required
              value={adjDelta}
              onChange={(e) => setAdjDelta(e.target.value)}
              placeholder="e.g. +5 or -2"
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Reason</label>
            <input
              type="text"
              required
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
