import { useState, useMemo } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { getCustomerBalance, getProductLiveStock, getSupplierBalance } from '../../services/erpCalculations';
import { formatINR, INDIAN_STATES } from '../../utils/format';
import { isValidGSTIN, isValidPhone } from '../../utils/gst';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';

export function MasterDataPage() {
  const { state, can, saveRecord, deleteRecord, requestConfirm, notify } = useERP();
  const [tab, setTab] = useState('products');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');

  const brandMap = useMemo(() => new Map(state.brands.map((b) => [b.id, b.name])), [state.brands]);
  const categoryMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);

  const productsEnriched = useMemo(
    () =>
      state.products.map((p) => ({
        ...p,
        brandName: brandMap.get(p.brandId) || '-',
        categoryName: categoryMap.get(p.categoryId)?.name || '-',
        liveStock: getProductLiveStock(p, state.imeis),
      })),
    [state.products, state.imeis, brandMap, categoryMap]
  );

  const customersEnriched = useMemo(
    () => state.customers.map((c) => ({ ...c, balance: getCustomerBalance(c.id, state) })),
    [state]
  );

  const suppliersEnriched = useMemo(
    () => state.suppliers.map((s) => ({ ...s, balance: getSupplierBalance(s.id, state) })),
    [state]
  );

  const openNew = () => {
    setEditing(null);
    setFormError('');
    if (tab === 'products') {
      setForm({
        sku: '',
        name: '',
        brandId: state.brands[0]?.id || '',
        categoryId: state.categories[0]?.id || '',
        variant: '',
        hsnCode: '8517',
        gstRate: 18,
        mrp: '',
        purchasePrice: '',
        sellingPrice: '',
        trackImei: true,
        warrantyMonths: 12,
        stockQty: 0,
        reorderLevel: 2,
        active: true,
      });
    } else if (tab === 'brands') {
      setForm({ name: '', origin: 'India', supportContact: '', active: true });
    } else if (tab === 'categories') {
      setForm({ name: '', type: 'accessory', defaultHsn: '8517', defaultGst: 18, trackImei: false });
    } else if (tab === 'customers') {
      setForm({ name: '', phone: '', email: '', gstin: '', address: '', city: 'Jaipur', state: 'Rajasthan', stateCode: '08', type: 'Retail', openingBalance: 0 });
    } else if (tab === 'suppliers') {
      setForm({ name: '', contactPerson: '', phone: '', email: '', gstin: '', address: '', city: 'Jaipur', state: 'Rajasthan', stateCode: '08', paymentTerms: '15 Days', openingBalance: 0 });
    }
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setFormError('');
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleDelete = (collection, row, label) => {
    requestConfirm({
      title: `Delete ${label}?`,
      message: `Are you sure you want to delete "${row.name}"? Existing historical transactions remain preserved.`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: () => deleteRecord(collection, row.id, label),
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');

    if (!String(form.name || '').trim()) {
      setFormError('Name is required.');
      return;
    }

    if (tab === 'products') {
      if (!form.brandId || !form.categoryId) {
        setFormError('Please select both brand and category.');
        return;
      }
      if (Number(form.sellingPrice) <= 0 || Number(form.purchasePrice) < 0) {
        setFormError('Enter valid purchase and selling prices.');
        return;
      }
      saveRecord(
        'products',
        {
          ...form,
          sku: form.sku?.trim() || `SKU-${Date.now().toString().slice(-5)}`,
          gstRate: Number(form.gstRate) || 18,
          mrp: Number(form.mrp) || Number(form.sellingPrice) || 0,
          purchasePrice: Number(form.purchasePrice) || 0,
          sellingPrice: Number(form.sellingPrice) || 0,
          warrantyMonths: Number(form.warrantyMonths) || 0,
          stockQty: form.trackImei ? 0 : Math.max(0, Number(form.stockQty) || 0),
          reorderLevel: Math.max(0, Number(form.reorderLevel) || 0),
        },
        'Product'
      );
    } else if (tab === 'brands') {
      saveRecord('brands', form, 'Brand');
    } else if (tab === 'categories') {
      saveRecord('categories', { ...form, defaultGst: Number(form.defaultGst) || 18 }, 'Category');
    } else if (tab === 'customers' || tab === 'suppliers') {
      if (!isValidPhone(form.phone)) {
        setFormError('Enter a valid 10-digit Indian phone number.');
        return;
      }
      if (!isValidGSTIN(form.gstin)) {
        setFormError('GSTIN format is invalid (expected 15-character Indian GSTIN).');
        return;
      }
      const st = INDIAN_STATES.find((s) => s.code === form.stateCode);
      const cleaned = {
        ...form,
        gstin: String(form.gstin || '').trim().toUpperCase(),
        state: st?.name || form.state,
        openingBalance: Number(form.openingBalance) || 0,
      };
      saveRecord(tab, cleaned, tab === 'customers' ? 'Customer' : 'Supplier');
    } else {
      notify('Unknown tab', 'error');
    }
    setModalOpen(false);
  };

  const canCreate = can('master_data', 'create');
  const canEdit = can('master_data', 'edit');
  const canDelete = can('master_data', 'delete');

  const actionCol = (collection, label) => ({
    key: 'actions',
    label: 'Actions',
    sortable: false,
    align: 'right',
    render: (row) => (
      <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {canEdit && (
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="p-1.5 rounded text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
            title="Edit"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
        {canDelete && row.id !== 'cus_walkin' && (
          <button
            type="button"
            onClick={() => handleDelete(collection, row, label)}
            className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
            title="Delete"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    ),
  });

  const tabs = [
    { key: 'products', label: 'Products & Variants', count: state.products.length },
    { key: 'brands', label: 'Brands', count: state.brands.length },
    { key: 'categories', label: 'Categories', count: state.categories.length },
    { key: 'customers', label: 'Customers', count: state.customers.length },
    { key: 'suppliers', label: 'Suppliers', count: state.suppliers.length },
  ];

  const addLabels = {
    products: 'Add Product',
    brands: 'Add Brand',
    categories: 'Add Category',
    customers: 'Add Customer',
    suppliers: 'Add Supplier',
  };

  return (
    <div>
      <PageHeader
        title="Master Data"
        subtitle="Manage catalog SKUs, brands, categories, customers, and suppliers used across all ERP transactions"
        tabs={tabs}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          canCreate && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {addLabels[tab]}
            </button>
          )
        }
      />

      {tab === 'products' && (
        <DataTable
          data={productsEnriched}
          searchPlaceholder="Search product, SKU, variant, HSN..."
          searchKeys={['name', 'sku', 'variant', 'brandName', 'categoryName', 'hsnCode']}
          filters={[
            {
              key: 'categoryId',
              label: 'Category',
              options: state.categories.map((c) => ({ value: c.id, label: c.name })),
            },
            {
              key: 'brandId',
              label: 'Brand',
              options: state.brands.map((b) => ({ value: b.id, label: b.name })),
            },
            {
              key: 'trackImei',
              label: 'Tracking',
              options: [
                { value: 'true', label: 'IMEI Serial' },
                { value: 'false', label: 'Quantity Only' },
              ],
            },
          ]}
          columns={[
            {
              key: 'name',
              label: 'Product / Variant',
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
            { key: 'categoryName', label: 'Category' },
            {
              key: 'hsnCode',
              label: 'HSN / GST',
              render: (r) => (
                <span className="text-[12.5px] tabular-nums">
                  <span className="font-mono text-slate-700">{r.hsnCode}</span> · {r.gstRate}%
                </span>
              ),
            },
            {
              key: 'purchasePrice',
              label: 'Cost',
              align: 'right',
              render: (r) => formatINR(r.purchasePrice),
            },
            {
              key: 'sellingPrice',
              label: 'Sell Price',
              align: 'right',
              render: (r) => <span className="font-medium text-slate-900">{formatINR(r.sellingPrice)}</span>,
            },
            {
              key: 'liveStock',
              label: 'Stock',
              align: 'right',
              render: (r) => (
                <span className={r.liveStock <= r.reorderLevel ? 'text-amber-700 font-semibold' : 'text-slate-800'}>
                  {r.liveStock} {r.trackImei ? 'IMEI' : 'qty'}
                </span>
              ),
            },
            actionCol('products', 'Product'),
          ]}
        />
      )}

      {tab === 'brands' && (
        <DataTable
          data={state.brands}
          searchPlaceholder="Search brands..."
          searchKeys={['name', 'origin', 'supportContact']}
          columns={[
            { key: 'name', label: 'Brand Name', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'origin', label: 'Country' },
            { key: 'supportContact', label: 'Service Helpline', cellClassName: 'font-mono text-[12.5px]' },
            {
              key: 'count',
              label: 'Products',
              align: 'right',
              sortValue: (r) => state.products.filter((p) => p.brandId === r.id).length,
              render: (r) => state.products.filter((p) => p.brandId === r.id).length,
            },
            {
              key: 'active',
              label: 'Status',
              render: (r) => <StatusText status={r.active ? 'active' : 'inactive'} />,
            },
            actionCol('brands', 'Brand'),
          ]}
        />
      )}

      {tab === 'categories' && (
        <DataTable
          data={state.categories}
          searchPlaceholder="Search categories..."
          searchKeys={['name', 'type', 'defaultHsn']}
          columns={[
            { key: 'name', label: 'Category', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'type', label: 'Type', render: (r) => <span className="capitalize">{r.type}</span> },
            { key: 'defaultHsn', label: 'Default HSN', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'defaultGst', label: 'Default GST', align: 'right', render: (r) => `${r.defaultGst}%` },
            { key: 'trackImei', label: 'Inventory Mode', render: (r) => (r.trackImei ? 'IMEI / Serial' : 'Quantity') },
            actionCol('categories', 'Category'),
          ]}
        />
      )}

      {tab === 'customers' && (
        <DataTable
          data={customersEnriched}
          searchPlaceholder="Search customer, phone, GSTIN, city..."
          searchKeys={['name', 'phone', 'gstin', 'city', 'type']}
          filters={[
            {
              key: 'type',
              label: 'Type',
              options: [
                { value: 'Retail', label: 'Retail (B2C)' },
                { value: 'B2B', label: 'Business (B2B)' },
              ],
            },
          ]}
          columns={[
            {
              key: 'name',
              label: 'Customer',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.name}</div>
                  <div className="text-[11.5px] text-slate-500">{r.type} · {r.city}, {r.state}</div>
                </div>
              ),
            },
            { key: 'phone', label: 'Phone', cellClassName: 'font-mono text-[12.5px]' },
            {
              key: 'gstin',
              label: 'GSTIN',
              render: (r) => <span className="font-mono text-[12px] text-slate-600">{r.gstin || 'Unregistered'}</span>,
            },
            {
              key: 'balance',
              label: 'Receivable',
              align: 'right',
              render: (r) => (
                <span className={r.balance > 0 ? 'font-semibold text-red-700' : 'text-slate-600'}>
                  {formatINR(r.balance)}
                </span>
              ),
            },
            actionCol('customers', 'Customer'),
          ]}
        />
      )}

      {tab === 'suppliers' && (
        <DataTable
          data={suppliersEnriched}
          searchPlaceholder="Search supplier, contact, GSTIN, city..."
          searchKeys={['name', 'contactPerson', 'phone', 'gstin', 'city']}
          columns={[
            {
              key: 'name',
              label: 'Supplier',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.name}</div>
                  <div className="text-[11.5px] text-slate-500">{r.contactPerson} · {r.city}, {r.state}</div>
                </div>
              ),
            },
            { key: 'phone', label: 'Phone', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'gstin', label: 'GSTIN', cellClassName: 'font-mono text-[12px]' },
            { key: 'paymentTerms', label: 'Terms' },
            {
              key: 'balance',
              label: 'Payable',
              align: 'right',
              render: (r) => (
                <span className={r.balance > 0 ? 'font-semibold text-amber-700' : 'text-slate-600'}>
                  {formatINR(r.balance)}
                </span>
              ),
            },
            actionCol('suppliers', 'Supplier'),
          ]}
        />
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editing ? 'Edit' : 'Add'} ${tab === 'products' ? 'Product' : tab.slice(0, -1).replace(/^./, (c) => c.toUpperCase())}`}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="master-form"
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Save Changes
            </button>
          </>
        }
      >
        <form id="master-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          {tab === 'products' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Product Name *</label>
                <input
                  type="text"
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  placeholder="e.g. Samsung Galaxy S25"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">SKU</label>
                <input
                  type="text"
                  value={form.sku || ''}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  placeholder="SAM-S25-256"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Variant (RAM/Storage/Color)</label>
                <input
                  type="text"
                  value={form.variant || ''}
                  onChange={(e) => setForm({ ...form, variant: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  placeholder="12GB/256GB / Navy"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Brand *</label>
                <select
                  value={form.brandId || ''}
                  onChange={(e) => setForm({ ...form, brandId: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1D4ED8]"
                >
                  {state.brands.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Category *</label>
                <select
                  value={form.categoryId || ''}
                  onChange={(e) => {
                    const cat = state.categories.find((c) => c.id === e.target.value);
                    setForm({
                      ...form,
                      categoryId: e.target.value,
                      hsnCode: cat?.defaultHsn || form.hsnCode,
                      gstRate: cat?.defaultGst ?? form.gstRate,
                      trackImei: cat ? cat.trackImei : form.trackImei,
                    });
                  }}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1D4ED8]"
                >
                  {state.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">HSN Code</label>
                <input
                  type="text"
                  value={form.hsnCode || ''}
                  onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">GST Rate (%)</label>
                <select
                  value={form.gstRate ?? 18}
                  onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}%</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Purchase Price (Excl. GST) *</label>
                <input
                  type="number"
                  min="0"
                  value={form.purchasePrice ?? ''}
                  onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Selling Price (Excl. GST) *</label>
                <input
                  type="number"
                  min="0"
                  value={form.sellingPrice ?? ''}
                  onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">MRP (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={form.mrp ?? ''}
                  onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Warranty (Months)</label>
                <input
                  type="number"
                  min="0"
                  value={form.warrantyMonths ?? 12}
                  onChange={(e) => setForm({ ...form, warrantyMonths: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Reorder Alert Level</label>
                <input
                  type="number"
                  min="0"
                  value={form.reorderLevel ?? 2}
                  onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              {!form.trackImei && (
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Opening Stock Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={form.stockQty ?? 0}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              )}
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="trackImei"
                  type="checkbox"
                  checked={Boolean(form.trackImei)}
                  onChange={(e) => setForm({ ...form, trackImei: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <label htmlFor="trackImei" className="text-[13px] text-slate-700">
                  Track individual 15-digit IMEI / serial numbers (recommended for smartphones &amp; feature phones)
                </label>
              </div>
            </div>
          )}

          {tab === 'brands' && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Brand Name *</label>
                <input
                  type="text"
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Country of Origin</label>
                <input
                  type="text"
                  value={form.origin || ''}
                  onChange={(e) => setForm({ ...form, origin: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Service Center Helpline</label>
                <input
                  type="text"
                  value={form.supportContact || ''}
                  onChange={(e) => setForm({ ...form, supportContact: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {tab === 'categories' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Category Name *</label>
                <input
                  type="text"
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Type</label>
                <select
                  value={form.type || 'accessory'}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  <option value="phone">Phone</option>
                  <option value="accessory">Accessory</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Default HSN</label>
                <input
                  type="text"
                  value={form.defaultHsn || ''}
                  onChange={(e) => setForm({ ...form, defaultHsn: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Default GST (%)</label>
                <select
                  value={form.defaultGst ?? 18}
                  onChange={(e) => setForm({ ...form, defaultGst: Number(e.target.value) })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}%</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  id="catTrack"
                  type="checkbox"
                  checked={Boolean(form.trackImei)}
                  onChange={(e) => setForm({ ...form, trackImei: e.target.checked })}
                />
                <label htmlFor="catTrack" className="text-[13px] text-slate-700">Track IMEI by default</label>
              </div>
            </div>
          )}

          {(tab === 'customers' || tab === 'suppliers') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">
                  {tab === 'customers' ? 'Customer Name *' : 'Supplier / Firm Name *'}
                </label>
                <input
                  type="text"
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              {tab === 'suppliers' && (
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={form.contactPerson || ''}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
                <input
                  type="text"
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">GSTIN (Optional for B2C)</label>
                <input
                  type="text"
                  value={form.gstin || ''}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                  placeholder="08AABCS1429B1Z5"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">State (GST Supply Code)</label>
                <select
                  value={form.stateCode || '08'}
                  onChange={(e) => setForm({ ...form, stateCode: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={form.city || ''}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              {tab === 'customers' ? (
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Customer Type</label>
                  <select
                    value={form.type || 'Retail'}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Retail">Retail (B2C)</option>
                    <option value="B2B">Business (B2B)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Payment Terms</label>
                  <input
                    type="text"
                    value={form.paymentTerms || '15 Days'}
                    onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Opening Balance (₹)</label>
                <input
                  type="number"
                  value={form.openingBalance ?? 0}
                  onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
