import { useCallback, useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, Download, RefreshCw, Boxes, PackageCheck, Smartphone, AlertTriangle } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatINR, exportToCSV, round2, todayISO } from '../../utils/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';

function extractApiError(err, fallback = 'Operation failed.') {
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message).join(' ');
  }
  return err?.message || fallback;
}

function nextDocNumber(prefix, list, field) {
  const regex = /(\d+)$/;
  let max = 0;
  for (const item of list) {
    const val = String(item[field] || '');
    const m = val.match(regex);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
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

export function InventoryPage() {
  const { moduleSubIntent, clearIntent, hasPermission, notify } = useERP();
  const [tab, setTab] = useState('stock');

  const canReadProducts = hasPermission('product', 'read');
  const canReadBrands = hasPermission('brand', 'read');
  const canReadCategories = hasPermission('category', 'read');
  const canReadImei = hasPermission('imei', 'read');
  const canReadAdjustments = hasPermission('stock_adjustment', 'read');
  const canReadStockMovements = hasPermission('stock_movement', 'read');
  const canCreateAdjustment = hasPermission('stock_adjustment', 'create');
  const canReadStockOverview = canReadProducts && (canReadStockMovements || canReadAdjustments);

  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);
  const [imeis, setImeis] = useState([]);
  const [stockAdjustments, setStockAdjustments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [adjustProd, setAdjustProd] = useState(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjDeductionType, setAdjDeductionType] = useState('decrease');
  const [adjReason, setAdjReason] = useState('Physical count reconciliation');
  const [adjError, setAdjError] = useState('');
  const [adjSaving, setAdjSaving] = useState(false);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const results = await Promise.allSettled([
        canReadStockOverview ? fetchAllPages(api.products) : Promise.resolve([]),
        canReadStockOverview && canReadBrands ? fetchAllPages(api.brands) : Promise.resolve([]),
        canReadStockOverview && canReadCategories ? fetchAllPages(api.categories) : Promise.resolve([]),
        canReadImei ? fetchAllPages(api.imeis) : Promise.resolve([]),
        canReadAdjustments ? fetchAllPages(api.stockAdjustments) : Promise.resolve([]),
      ]);

      const [prodRes, brandRes, catRes, imeiRes, adjRes] = results;
      const prodRows = prodRes.status === 'fulfilled' ? prodRes.value : [];
      const brandRows = brandRes.status === 'fulfilled' ? brandRes.value : [];
      const catRows = catRes.status === 'fulfilled' ? catRes.value : [];
      const imeiRows = imeiRes.status === 'fulfilled' ? imeiRes.value : [];
      const adjRows = adjRes.status === 'fulfilled' ? adjRes.value : [];

      setProducts(
        prodRows.map((p) => ({
          ...p,
          id: String(p._id),
          brandId: String(p.brandId?._id || p.brandId || ''),
          categoryId: String(p.categoryId?._id || p.categoryId || ''),
          brandNameFromPop: p.brandId?.name || '',
          categoryNameFromPop: p.categoryId?.name || '',
          currentStock: Number(p.currentStock) || 0,
          reorderLevel: Number(p.reorderLevel) || 0,
          purchasePrice: Number(p.purchasePrice) || 0,
          trackImei: Boolean(p.trackImei),
        }))
      );

      setBrands(brandRows.map((b) => ({ ...b, id: String(b._id) })));
      setCategories(catRows.map((c) => ({ ...c, id: String(c._id) })));
      setImeis(
        imeiRows.map((i) => ({
          ...i,
          id: String(i._id),
          imeiNumber: i.imeiNumber || '',
          serialNumber: i.serialNumber || '',
          productName: i.productName || i.purchaseItemId?.productId?.name || 'Product',
          variant: i.variant || i.purchaseItemId?.productId?.variant || '',
          sku: i.sku || i.purchaseItemId?.productId?.sku || '',
        }))
      );
      setStockAdjustments(
        adjRows.map((a) => ({
          ...a,
          id: String(a._id),
          productName: a.productName || a.productId?.name || 'Product',
          variant: a.variant || a.productId?.variant || '',
          delta: Number(a.delta ?? (a.adjustmentType === 'increase' || a.adjustmentType === 'opening' ? a.quantity : -a.quantity)),
          userName: a.userName || a.userId?.email || '-',
        }))
      );

      const nonAuthErr = results.find((r) => r.status === 'rejected' && r.reason?.status !== 403);
      if (nonAuthErr) {
        setLoadError(extractApiError(nonAuthErr.reason, 'Failed to load inventory data from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [canReadStockOverview, canReadBrands, canReadCategories, canReadImei, canReadAdjustments]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  useEffect(() => {
    if (moduleSubIntent === 'imei') {
      if (canReadImei) {
        setTab('imei');
      }
      clearIntent();
    }
  }, [moduleSubIntent, canReadImei, clearIntent]);

  const brandMap = useMemo(() => new Map(brands.map((b) => [b.id, b.name])), [brands]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const stockRows = useMemo(
    () =>
      products.map((p) => {
        const liveStock = p.currentStock;
        const value = round2(liveStock * p.purchasePrice);
        const status =
          liveStock === 0
            ? 'out_of_stock'
            : liveStock <= p.reorderLevel
              ? 'low_stock'
              : 'in_stock';
        return {
          ...p,
          brandName: brandMap.get(p.brandId) || p.brandNameFromPop || '-',
          categoryName: catMap.get(p.categoryId) || p.categoryNameFromPop || '-',
          liveStock,
          value,
          stockStatus: status,
        };
      }),
    [products, brandMap, catMap]
  );

  const lowStockRows = useMemo(
    () => stockRows.filter((r) => r.liveStock <= r.reorderLevel),
    [stockRows]
  );

  const totalUnits = stockRows.reduce((a, r) => a + r.liveStock, 0);
  const totalValue = round2(stockRows.reduce((a, r) => a + r.value, 0));
  const imeisInStock = imeis.filter((i) => i.status === 'in_stock').length;
  const imeisSold = imeis.filter((i) => i.status === 'sold').length;

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjustProd) return;
    setAdjError('');

    const delta = parseInt(adjDelta, 10);
    if (!Number.isInteger(delta) || delta === 0) {
      setAdjError('Enter a non-zero whole number adjustment (+ or -).');
      return;
    }
    if (!String(adjReason || '').trim()) {
      setAdjError('Reason is required.');
      return;
    }

    const adjustmentType = delta > 0 ? 'increase' : adjDeductionType;
    const adjustmentNumber = nextDocNumber('ADJ/26-27/', stockAdjustments, 'adjustmentNumber');

    setAdjSaving(true);
    try {
      await api.stockAdjustments.create({
        productId: adjustProd.id,
        adjustmentNumber,
        adjustmentType,
        quantity: Math.abs(delta),
        reason: String(adjReason).trim(),
        adjustmentDate: todayISO(),
      });
      notify(`Stock adjusted for ${adjustProd.name} (${delta > 0 ? `+${delta}` : delta}).`, 'success');
      setAdjustProd(null);
      setAdjDelta('');
      await loadInventory();
    } catch (err) {
      setAdjError(extractApiError(err, 'Failed to apply stock adjustment.'));
    } finally {
      setAdjSaving(false);
    }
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

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canReadStockOverview) {
      list.push({ key: 'stock', label: 'Stock Summary', count: stockRows.length });
    }
    if (canReadImei) {
      list.push({ key: 'imei', label: 'IMEI Serial Registry', count: imeis.length });
    }
    if (canReadStockOverview) {
      list.push({ key: 'low', label: 'Low Stock Alerts', count: lowStockRows.length });
    }
    if (canReadAdjustments) {
      list.push({ key: 'adjustments', label: 'Adjustment Log', count: stockAdjustments.length });
    }
    return list;
  }, [canReadStockOverview, canReadImei, canReadAdjustments, stockRows.length, imeis.length, lowStockRows.length, stockAdjustments.length]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === tab)) {
      setTab(visibleTabs[0].key);
    }
  }, [visibleTabs, tab]);

  return (
    <div>
      <PageHeader
        title="Inventory Management"
        subtitle="Real-time SKU stock counts and individual 15-digit IMEI lifecycle tracking"
        tabs={visibleTabs}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={loadInventory}
              disabled={loading}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canReadStockOverview && (
              <button
                type="button"
                onClick={exportStockCSV}
                className="min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-500" />
                <span>Export Stock CSV</span>
              </button>
            )}
          </div>
        }
      />

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadInventory}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 mb-5">
        {canReadStockOverview && (
          <>
            <StatCard
              label="Stock Valuation (Cost)"
              value={formatINR(totalValue)}
              subtext="Across active catalog"
              icon={Boxes}
              tone="info"
              loading={loading && products.length === 0}
            />
            <StatCard
              label="Total Units Available"
              value={String(totalUnits)}
              subtext="Phones + Accessories"
              icon={PackageCheck}
              tone="primary"
              loading={loading && products.length === 0}
            />
          </>
        )}
        {canReadImei && (
          <StatCard
            label="IMEIs In Stock"
            value={String(imeisInStock)}
            subtext={`${imeisSold} sold`}
            icon={Smartphone}
            tone="success"
            loading={loading && imeis.length === 0}
          />
        )}
        {canReadStockOverview && (
          <StatCard
            label="Reorder Alerts"
            value={String(lowStockRows.length)}
            subtext="At or below threshold"
            icon={AlertTriangle}
            tone={lowStockRows.length > 0 ? 'warning' : 'success'}
            loading={loading && products.length === 0}
            onClick={() => setTab('low')}
          />
        )}
      </div>

      {tab === 'stock' && canReadStockOverview && (
        <DataTable
          data={stockRows}
          loading={loading}
          searchPlaceholder="Search SKU, product, brand..."
          searchKeys={['name', 'sku', 'variant', 'brandName', 'categoryName']}
          emptyTitle={loading ? 'Loading inventory...' : 'No products in stock catalog'}
          emptyDescription={
            loading
              ? 'Fetching live SKU stock balances from MongoDB.'
              : 'Add products in Master Data and record purchases to populate stock.'
          }
          filters={[
            {
              key: 'categoryId',
              label: 'Category',
              options: categories.map((c) => ({ value: c.id, label: c.name })),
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
                    {r.variant || 'Standard'} · <span className="font-mono">{r.sku}</span>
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
                !r.trackImei && canCreateAdjustment ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustProd(r);
                      setAdjDelta('');
                      setAdjDeductionType('decrease');
                      setAdjReason('Physical count reconciliation');
                      setAdjError('');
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

      {tab === 'imei' && canReadImei && (
        <DataTable
          data={imeis}
          loading={loading}
          searchPlaceholder="Scan or search 15-digit IMEI, product, invoice, customer..."
          searchKeys={['imeiNumber', 'serialNumber', 'productName', 'sku', 'variant', 'purchaseNumber', 'invoiceNumber', 'customerName', 'supplierName']}
          emptyTitle={loading ? 'Loading IMEI registry...' : 'No registered IMEIs yet'}
          emptyDescription={
            loading
              ? 'Fetching tracked IMEI serial numbers from MongoDB.'
              : 'IMEIs appear here automatically when confirmed on a Purchase Bill.'
          }
          filters={[
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'in_stock', label: 'In Stock' },
                { value: 'sold', label: 'Sold' },
                { value: 'in_service', label: 'In Service' },
                { value: 'damaged', label: 'Damaged' },
                { value: 'returned_to_supplier', label: 'Returned to Supplier' },
              ],
            },
          ]}
          columns={[
            {
              key: 'imeiNumber',
              label: 'IMEI / Serial Number',
              render: (r) => (
                <div>
                  <div className="font-mono text-[12.5px] font-medium text-slate-900">{r.imeiNumber}</div>
                  {r.serialNumber && (
                    <div className="font-mono text-[11px] text-slate-500">S/N: {r.serialNumber}</div>
                  )}
                </div>
              ),
            },
            {
              key: 'productName',
              label: 'Model',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.productName}</div>
                  <div className="text-[11.5px] text-slate-500">{r.variant || r.sku}</div>
                </div>
              ),
            },
            {
              key: 'purchaseNumber',
              label: 'Purchase In',
              render: (r) =>
                r.purchaseNumber ? (
                  <div className="text-[12px]">
                    <div className="font-mono text-slate-800">{r.purchaseNumber}</div>
                    <div className="text-slate-500">{formatDate(r.purchaseDate)}</div>
                  </div>
                ) : (
                  <span className="text-slate-400">—</span>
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

      {tab === 'low' && canReadStockOverview && (
        <DataTable
          data={lowStockRows}
          loading={loading}
          searchPlaceholder="Search low stock items..."
          searchKeys={['name', 'sku', 'brandName']}
          emptyTitle={loading ? 'Checking stock levels...' : 'Healthy inventory levels'}
          emptyDescription={
            loading
              ? 'Checking current stock thresholds.'
              : 'No products are currently at or below their reorder level.'
          }
          columns={[
            { key: 'name', label: 'Product', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'variant', label: 'Variant', render: (r) => r.variant || 'Standard' },
            { key: 'brandName', label: 'Brand' },
            { key: 'liveStock', label: 'Available', align: 'right', render: (r) => <span className="font-semibold text-red-700">{r.liveStock}</span> },
            { key: 'reorderLevel', label: 'Reorder At', align: 'right' },
            { key: 'stockStatus', label: 'Alert', render: (r) => <StatusText status={r.stockStatus} /> },
          ]}
        />
      )}

      {tab === 'adjustments' && canReadAdjustments && (
        <DataTable
          data={stockAdjustments}
          loading={loading}
          searchPlaceholder="Search adjustment logs..."
          searchKeys={['adjustmentNumber', 'productName', 'reason', 'userName']}
          emptyTitle={loading ? 'Loading adjustments...' : 'No manual stock adjustments'}
          emptyDescription={
            loading
              ? 'Fetching stock adjustments from MongoDB.'
              : 'Quantity reconciliations for accessories will appear here.'
          }
          columns={[
            { key: 'adjustmentDate', label: 'Date', render: (r) => formatDate(r.adjustmentDate) },
            {
              key: 'productName',
              label: 'Product',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.productName}</div>
                  <div className="font-mono text-[11px] text-slate-500">{r.adjustmentNumber}</div>
                </div>
              ),
            },
            {
              key: 'previousQty',
              label: 'Previous',
              align: 'right',
              render: (r) => (r.previousQty !== null && r.previousQty !== undefined ? r.previousQty : '—'),
            },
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
            {
              key: 'newQty',
              label: 'New Qty',
              align: 'right',
              render: (r) => (r.newQty !== null && r.newQty !== undefined ? r.newQty : '—'),
            },
            { key: 'reason', label: 'Reason' },
            { key: 'userName', label: 'By' },
          ]}
        />
      )}

      <Modal
        open={Boolean(adjustProd)}
        onClose={() => {
          if (!adjSaving) setAdjustProd(null);
        }}
        title={`Adjust Accessory Stock · ${adjustProd?.name || ''}`}
        subtitle={`Current quantity: ${adjustProd?.liveStock ?? 0}. Use negative value to deduct (e.g. -2 for damaged unit).`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAdjustProd(null)}
              disabled={adjSaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="adj-form"
              disabled={adjSaving}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {adjSaving ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </>
        }
      >
        <form id="adj-form" onSubmit={handleAdjustSubmit} className="space-y-3.5">
          {adjError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {adjError}
            </div>
          )}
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
          {Number(adjDelta) < 0 && (
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Deduction Type</label>
              <Select
                value={adjDeductionType}
                onChange={(e) => setAdjDeductionType(e.target.value)}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="decrease">Decrease (Count Mismatch)</option>
                <option value="damage">Damaged / Write-off</option>
              </Select>
            </div>
          )}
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
