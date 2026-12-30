import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, RefreshCw } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatINR, INDIAN_STATES } from '../../utils/format';
import { isValidGSTIN, isValidPhone } from '../../utils/gst';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { Select } from '../../components/ui/Select';

const CATEGORY_TYPE_LABELS = {
  smartphone: 'Smartphone',
  feature_phone: 'Feature Phone',
  tablet: 'Tablet',
  accessory: 'Accessory',
  spare_part: 'Spare Part',
  wearable: 'Wearable',
  other: 'Other',
};

const CUSTOMER_TYPE_LABELS = {
  retail: 'Retail (B2C)',
  b2b: 'Business (B2B)',
  wholesale: 'Wholesale',
  walkin: 'Walk-in',
};

function extractApiError(err, fallback = 'Operation failed.') {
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

function normalizeBrand(b) {
  return {
    ...b,
    id: String(b._id),
    origin: b.origin || '',
    supportContact: b.supportContact || '',
    isActive: b.isActive !== false,
  };
}

function normalizeCategory(c) {
  return {
    ...c,
    id: String(c._id),
    type: c.type || 'other',
    defaultHsn: c.defaultHsn || '',
    defaultGst: Number(c.defaultGst ?? 18),
    trackImei: Boolean(c.trackImei),
  };
}

function normalizeProduct(p) {
  const brandId = String(p.brandId?._id || p.brandId || '');
  const categoryId = String(p.categoryId?._id || p.categoryId || '');
  return {
    ...p,
    id: String(p._id),
    brandId,
    categoryId,
    brandNameFromPop: p.brandId?.name || '',
    categoryNameFromPop: p.categoryId?.name || '',
    hsn: p.hsn || '',
    variant: p.variant || '',
    gstRate: Number(p.gstRate ?? 18),
    mrp: Number(p.mrp ?? 0),
    purchasePrice: Number(p.purchasePrice ?? 0),
    sellingPrice: Number(p.sellingPrice ?? 0),
    reorderLevel: Number(p.reorderLevel ?? 0),
    currentStock: Number(p.currentStock ?? 0),
    warrantyMonths: Number(p.warrantyMonths ?? 0),
    trackImei: Boolean(p.trackImei),
    isActive: p.isActive !== false,
  };
}

function normalizeCustomer(c) {
  return {
    ...c,
    id: String(c._id),
    email: c.email || '',
    gstin: c.gstin || '',
    address: c.address || '',
    state: c.state || '',
    customerType: c.customerType || 'retail',
    openingBalance: Number(c.openingBalance ?? 0),
    balance: Number(c.balance ?? c.openingBalance ?? 0),
    refundableBalance: Number(c.refundableBalance ?? 0),
  };
}

function normalizeSupplier(s) {
  return {
    ...s,
    id: String(s._id),
    contactPerson: s.contactPerson || '',
    email: s.email || '',
    gstin: s.gstin || '',
    address: s.address || '',
    state: s.state || '',
    paymentTerms: s.paymentTerms || '',
    openingBalance: Number(s.openingBalance ?? 0),
    balance: Number(s.balance ?? s.openingBalance ?? 0),
  };
}

const TAB_RESOURCE = {
  products: 'product',
  brands: 'brand',
  categories: 'category',
  customers: 'customer',
  suppliers: 'supplier',
};

export function MasterDataPage() {
  const { state: erpState, currentUser, can, requestConfirm, notify } = useERP();
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [quickBrandOpen, setQuickBrandOpen] = useState(false);
  const [quickBrand, setQuickBrand] = useState({ name: '', origin: 'India', supportContact: '' });
  const [quickBrandError, setQuickBrandError] = useState('');
  const [quickBrandSaving, setQuickBrandSaving] = useState(false);

  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCat, setQuickCat] = useState({
    name: '',
    type: 'smartphone',
    defaultHsn: '8517',
    defaultGst: 18,
    trackImei: true,
  });
  const [quickCatError, setQuickCatError] = useState('');
  const [quickCatSaving, setQuickCatSaving] = useState(false);

  const defaultState = useMemo(() => {
    const storeStateName = erpState?.tenant?.state || 'Gujarat';
    return INDIAN_STATES.find((s) => s.name === storeStateName) || { code: '24', name: 'Gujarat' };
  }, [erpState?.tenant?.state]);

  const hasResourcePerm = useCallback(
    (resource, action) => {
      if (!currentUser) return false;
      if (currentUser.role === 'Super Admin' || currentUser.isPlatformSuperAdmin) return true;
      if (currentUser.backendAuthenticated && Array.isArray(currentUser.permissions)) {
        return currentUser.permissions.includes(`${resource}:${action}`);
      }
      const mappedAction = action === 'update' ? 'edit' : action === 'read' ? 'view' : action;
      return can('master_data', mappedAction);
    },
    [currentUser, can]
  );

  const loadMasterData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const fetchIfAllowed = (resource, fetcher) =>
        hasResourcePerm(resource, 'read') ? fetcher() : Promise.resolve([]);

      const results = await Promise.allSettled([
        fetchIfAllowed('product', () => fetchAllPages(api.products)),
        fetchIfAllowed('brand', () => fetchAllPages(api.brands)),
        fetchIfAllowed('category', () => fetchAllPages(api.categories)),
        fetchIfAllowed('customer', () => fetchAllPages(api.customers)),
        fetchIfAllowed('supplier', () => fetchAllPages(api.suppliers)),
      ]);

      const [prodRes, brandRes, catRes, custRes, supRes] = results;
      if (prodRes.status === 'fulfilled') setProducts(prodRes.value.map(normalizeProduct));
      if (brandRes.status === 'fulfilled') setBrands(brandRes.value.map(normalizeBrand));
      if (catRes.status === 'fulfilled') setCategories(catRes.value.map(normalizeCategory));
      if (custRes.status === 'fulfilled') setCustomers(custRes.value.map(normalizeCustomer));
      if (supRes.status === 'fulfilled') setSuppliers(supRes.value.map(normalizeSupplier));

      const nonAuthFailure = results.find(
        (r) => r.status === 'rejected' && r.reason?.status !== 403
      );
      if (nonAuthFailure) {
        setLoadError(extractApiError(nonAuthFailure.reason, 'Failed to load master data from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [hasResourcePerm]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  const brandMap = useMemo(() => new Map(brands.map((b) => [b.id, b.name])), [brands]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const productsEnriched = useMemo(
    () =>
      products.map((p) => ({
        ...p,
        brandName: brandMap.get(p.brandId) || p.brandNameFromPop || '-',
        categoryName: categoryMap.get(p.categoryId)?.name || p.categoryNameFromPop || '-',
        liveStock: p.currentStock,
      })),
    [products, brandMap, categoryMap]
  );

  const productCountByBrand = useMemo(() => {
    const counts = new Map();
    for (const p of products) {
      counts.set(p.brandId, (counts.get(p.brandId) || 0) + 1);
    }
    return counts;
  }, [products]);

  const openNew = () => {
    setEditing(null);
    setFormError('');
    if (tab === 'products') {
      const defaultCategory = categories[0];
      setForm({
        sku: '',
        name: '',
        brandId: brands[0]?.id || '',
        categoryId: defaultCategory?.id || '',
        variant: '',
        hsn: defaultCategory?.defaultHsn || '8517',
        gstRate: defaultCategory?.defaultGst ?? 18,
        mrp: '',
        purchasePrice: '',
        sellingPrice: '',
        trackImei: defaultCategory ? Boolean(defaultCategory.trackImei) : true,
        warrantyMonths: 12,
        currentStock: 0,
        reorderLevel: 2,
        isActive: true,
      });
    } else if (tab === 'brands') {
      setForm({ name: '', origin: 'India', supportContact: '', isActive: true });
    } else if (tab === 'categories') {
      setForm({ name: '', type: 'accessory', defaultHsn: '8517', defaultGst: 18, trackImei: false });
    } else if (tab === 'customers') {
      setForm({
        name: '',
        phone: '',
        email: '',
        gstin: '',
        address: '',
        state: defaultState.name,
        stateCode: defaultState.code,
        customerType: 'retail',
        openingBalance: 0,
      });
    } else if (tab === 'suppliers') {
      setForm({
        name: '',
        contactPerson: '',
        phone: '',
        email: '',
        gstin: '',
        address: '',
        state: defaultState.name,
        stateCode: defaultState.code,
        paymentTerms: '15 Days',
        openingBalance: 0,
      });
    }
    setModalOpen(true);
  };

  const openQuickBrand = () => {
    setQuickBrandError('');
    setQuickBrand({ name: '', origin: 'India', supportContact: '' });
    setQuickBrandOpen(true);
  };

  const openQuickCategory = () => {
    setQuickCatError('');
    setQuickCat({
      name: '',
      type: 'smartphone',
      defaultHsn: '8517',
      defaultGst: 18,
      trackImei: true,
    });
    setQuickCatOpen(true);
  };

  const handleQuickBrandSubmit = async (e) => {
    e.preventDefault();
    setQuickBrandError('');
    const name = String(quickBrand.name || '').trim();
    if (!name) {
      setQuickBrandError('Brand name is required.');
      return;
    }
    setQuickBrandSaving(true);
    try {
      const res = await api.brands.create({
        name,
        origin: String(quickBrand.origin || '').trim(),
        supportContact: String(quickBrand.supportContact || '').trim(),
        isActive: true,
      });
      const created = res?.data;
      if (created?._id) {
        const norm = normalizeBrand(created);
        setBrands((prev) =>
          [...prev, norm].sort((a, b) => a.name.localeCompare(b.name))
        );
        setForm((prev) => ({ ...prev, brandId: norm.id }));
        notify(`Brand "${norm.name}" added.`, 'success');
      }
      setQuickBrandOpen(false);
    } catch (err) {
      setQuickBrandError(extractApiError(err, 'Failed to create brand.'));
    } finally {
      setQuickBrandSaving(false);
    }
  };

  const handleQuickCategorySubmit = async (e) => {
    e.preventDefault();
    setQuickCatError('');
    const name = String(quickCat.name || '').trim();
    if (!name) {
      setQuickCatError('Category name is required.');
      return;
    }
    setQuickCatSaving(true);
    try {
      const res = await api.categories.create({
        name,
        type: quickCat.type || 'smartphone',
        defaultHsn: String(quickCat.defaultHsn || '').trim(),
        defaultGst:
          quickCat.defaultGst !== '' && quickCat.defaultGst !== undefined && quickCat.defaultGst !== null
            ? Number(quickCat.defaultGst)
            : 18,
        trackImei: Boolean(quickCat.trackImei),
      });
      const created = res?.data;
      if (created?._id) {
        const norm = normalizeCategory(created);
        setCategories((prev) =>
          [...prev, norm].sort((a, b) => a.name.localeCompare(b.name))
        );
        setForm((prev) => ({
          ...prev,
          categoryId: norm.id,
          hsn: norm.defaultHsn || prev.hsn,
          gstRate: norm.defaultGst ?? prev.gstRate,
          trackImei: Boolean(norm.trackImei),
        }));
        notify(`Category "${norm.name}" added.`, 'success');
      }
      setQuickCatOpen(false);
    } catch (err) {
      setQuickCatError(extractApiError(err, 'Failed to create category.'));
    } finally {
      setQuickCatSaving(false);
    }
  };

  const openEdit = (row) => {
    setEditing(row);
    setFormError('');
    if (tab === 'customers' || tab === 'suppliers') {
      const matched = INDIAN_STATES.find((s) => s.name === row.state);
      setForm({
        ...row,
        stateCode: matched?.code || defaultState.code,
        state: matched?.name || row.state || defaultState.name,
      });
    } else {
      setForm({ ...row });
    }
    setModalOpen(true);
  };

  const handleDelete = (collection, row, label) => {
    requestConfirm({
      title: `Delete ${label}?`,
      message: `Are you sure you want to delete "${row.name}"? Existing historical transactions remain preserved.`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api[collection].remove(row.id);
          notify(`${label} deleted successfully.`, 'success');
          await loadMasterData();
        } catch (err) {
          notify(extractApiError(err, `Failed to delete ${label.toLowerCase()}.`), 'error');
        }
      },
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!String(form.name || '').trim()) {
      setFormError('Name is required.');
      return;
    }

    let resourceApi;
    let payload;
    let entityLabel;

    if (tab === 'products') {
      if (!form.brandId || !form.categoryId) {
        setFormError('Please select both brand and category.');
        return;
      }
      if (Number(form.sellingPrice) <= 0 || Number(form.purchasePrice) < 0) {
        setFormError('Enter valid purchase and selling prices.');
        return;
      }
      const parsedGst =
        form.gstRate !== '' && form.gstRate !== undefined && form.gstRate !== null
          ? Number(form.gstRate)
          : 18;
      payload = {
        brandId: form.brandId,
        categoryId: form.categoryId,
        sku: form.sku?.trim() || `SKU-${Date.now().toString().slice(-5)}`,
        name: String(form.name).trim(),
        variant: String(form.variant || '').trim(),
        hsn: String(form.hsn || '').trim(),
        gstRate: parsedGst,
        mrp: Number(form.mrp) || Number(form.sellingPrice) || 0,
        purchasePrice: Number(form.purchasePrice) || 0,
        sellingPrice: Number(form.sellingPrice) || 0,
        warrantyMonths: Math.max(0, parseInt(form.warrantyMonths, 10) || 0),
        reorderLevel: Math.max(0, parseInt(form.reorderLevel, 10) || 0),
        trackImei: Boolean(form.trackImei),
        isActive: form.isActive !== false,
      };
      if (!editing) {
        payload.currentStock = form.trackImei ? 0 : Math.max(0, parseInt(form.currentStock, 10) || 0);
      }
      resourceApi = api.products;
      entityLabel = 'Product';
    } else if (tab === 'brands') {
      payload = {
        name: String(form.name).trim(),
        origin: String(form.origin || '').trim(),
        supportContact: String(form.supportContact || '').trim(),
        isActive: form.isActive !== false,
      };
      resourceApi = api.brands;
      entityLabel = 'Brand';
    } else if (tab === 'categories') {
      const parsedDefaultGst =
        form.defaultGst !== '' && form.defaultGst !== undefined && form.defaultGst !== null
          ? Number(form.defaultGst)
          : 18;
      payload = {
        name: String(form.name).trim(),
        type: form.type || 'accessory',
        defaultHsn: String(form.defaultHsn || '').trim(),
        defaultGst: parsedDefaultGst,
        trackImei: Boolean(form.trackImei),
      };
      resourceApi = api.categories;
      entityLabel = 'Category';
    } else if (tab === 'customers' || tab === 'suppliers') {
      if (!isValidPhone(form.phone)) {
        setFormError('Enter a valid 10-digit phone number.');
        return;
      }
      if (!isValidGSTIN(form.gstin)) {
        setFormError('GSTIN format is invalid (expected 15-character Indian GSTIN).');
        return;
      }
      const st = INDIAN_STATES.find((s) => s.code === form.stateCode);
      const common = {
        name: String(form.name).trim(),
        phone: String(form.phone || '').trim(),
        email: String(form.email || '').trim(),
        gstin: String(form.gstin || '').trim().toUpperCase(),
        address: String(form.address || '').trim(),
        state: st?.name || form.state || '',
        openingBalance: Number(form.openingBalance) || 0,
      };
      if (tab === 'customers') {
        payload = {
          ...common,
          customerType: form.customerType || 'retail',
        };
        resourceApi = api.customers;
        entityLabel = 'Customer';
      } else {
        payload = {
          ...common,
          contactPerson: String(form.contactPerson || '').trim(),
          paymentTerms: String(form.paymentTerms || '').trim(),
        };
        resourceApi = api.suppliers;
        entityLabel = 'Supplier';
      }
    } else {
      notify('Unknown tab', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editing?.id) {
        await resourceApi.update(editing.id, payload);
        notify(`${entityLabel} updated successfully.`, 'success');
      } else {
        await resourceApi.create(payload);
        notify(`${entityLabel} created successfully.`, 'success');
      }
      setModalOpen(false);
      await loadMasterData();
    } catch (err) {
      setFormError(extractApiError(err, `Failed to save ${entityLabel.toLowerCase()}.`));
    } finally {
      setSaving(false);
    }
  };

  const allTabs = useMemo(
    () => [
      { key: 'products', label: 'Products & Variants', count: products.length },
      { key: 'brands', label: 'Brands', count: brands.length },
      { key: 'categories', label: 'Categories', count: categories.length },
      { key: 'customers', label: 'Customers', count: customers.length },
      { key: 'suppliers', label: 'Suppliers', count: suppliers.length },
    ],
    [products.length, brands.length, categories.length, customers.length, suppliers.length]
  );

  const tabs = useMemo(
    () => allTabs.filter((t) => hasResourcePerm(TAB_RESOURCE[t.key], 'read')),
    [allTabs, hasResourcePerm]
  );

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.key === tab)) {
      setTab(tabs[0].key);
    }
  }, [tabs, tab]);

  const activeResource = TAB_RESOURCE[tab] || 'product';
  const canCreate = hasResourcePerm(activeResource, 'create');
  const canCreateBrand = hasResourcePerm('brand', 'create');
  const canCreateCategory = hasResourcePerm('category', 'create');

  const actionCol = (collection, label) => {
    const resKey = TAB_RESOURCE[collection] || activeResource;
    const rowCanEdit = hasResourcePerm(resKey, 'update');
    const rowCanDelete = hasResourcePerm(resKey, 'delete');
    if (!rowCanEdit && !rowCanDelete) return null;

    return {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {rowCanEdit && (
            <button
              type="button"
              onClick={() => openEdit(row)}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 transition-colors cursor-pointer"
              title="Edit"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {rowCanDelete && (
            <button
              type="button"
              onClick={() => handleDelete(collection, row, label)}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    };
  };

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
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={loadMasterData}
              disabled={loading}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={openNew}
                className="min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-2xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{addLabels[tab]}</span>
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
            onClick={loadMasterData}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {tab === 'products' && (
        <DataTable
          data={productsEnriched}
          loading={loading}
          searchPlaceholder="Search product, SKU, variant, HSN..."
          searchKeys={['name', 'sku', 'variant', 'brandName', 'categoryName', 'hsn']}
          filters={[
            {
              key: 'categoryId',
              label: 'Category',
              options: categories.map((c) => ({ value: c.id, label: c.name })),
            },
            {
              key: 'brandId',
              label: 'Brand',
              options: brands.map((b) => ({ value: b.id, label: b.name })),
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
          emptyTitle={loading ? 'Loading products...' : 'No products found'}
          emptyDescription={
            loading
              ? 'Fetching catalog SKUs from MongoDB.'
              : 'Add a brand and category first, then create your first product SKU.'
          }
          columns={[
            {
              key: 'name',
              label: 'Product / Variant',
              render: (r) => (
                <div>
                  <div className="flex items-center gap-2 font-medium text-slate-900">
                    <span>{r.name}</span>
                    {!r.isActive && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-500">
                        Inactive
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-500">
                    {r.variant || 'Standard'} · <span className="font-mono">{r.sku}</span>
                  </div>
                </div>
              ),
            },
            { key: 'brandName', label: 'Brand' },
            { key: 'categoryName', label: 'Category' },
            {
              key: 'hsn',
              label: 'HSN / GST',
              render: (r) => (
                <span className="text-[12.5px] tabular-nums">
                  <span className="font-mono text-slate-700">{r.hsn || '-'}</span> · {r.gstRate}%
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
          ].filter(Boolean)}
        />
      )}

      {tab === 'brands' && (
        <DataTable
          data={brands}
          loading={loading}
          searchPlaceholder="Search brands..."
          searchKeys={['name', 'origin', 'supportContact']}
          emptyTitle={loading ? 'Loading brands...' : 'No brands found'}
          emptyDescription={loading ? 'Fetching brands from MongoDB.' : 'Add mobile or accessory brands to start building your catalog.'}
          columns={[
            { key: 'name', label: 'Brand Name', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'origin', label: 'Country', render: (r) => r.origin || '-' },
            {
              key: 'supportContact',
              label: 'Service Helpline',
              cellClassName: 'font-mono text-[12.5px]',
              render: (r) => r.supportContact || '-',
            },
            {
              key: 'count',
              label: 'Products',
              align: 'right',
              sortValue: (r) => productCountByBrand.get(r.id) || 0,
              render: (r) => productCountByBrand.get(r.id) || 0,
            },
            {
              key: 'isActive',
              label: 'Status',
              render: (r) => <StatusText status={r.isActive ? 'active' : 'inactive'} />,
            },
            actionCol('brands', 'Brand'),
          ].filter(Boolean)}
        />
      )}

      {tab === 'categories' && (
        <DataTable
          data={categories}
          loading={loading}
          searchPlaceholder="Search categories..."
          searchKeys={['name', 'type', 'defaultHsn']}
          emptyTitle={loading ? 'Loading categories...' : 'No categories found'}
          emptyDescription={loading ? 'Fetching categories from MongoDB.' : 'Add device or accessory categories with default HSN and GST rates.'}
          columns={[
            { key: 'name', label: 'Category', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            {
              key: 'type',
              label: 'Type',
              render: (r) => CATEGORY_TYPE_LABELS[r.type] || r.type,
            },
            {
              key: 'defaultHsn',
              label: 'Default HSN',
              cellClassName: 'font-mono text-[12.5px]',
              render: (r) => r.defaultHsn || '-',
            },
            { key: 'defaultGst', label: 'Default GST', align: 'right', render: (r) => `${r.defaultGst}%` },
            { key: 'trackImei', label: 'Inventory Mode', render: (r) => (r.trackImei ? 'IMEI / Serial' : 'Quantity') },
            actionCol('categories', 'Category'),
          ].filter(Boolean)}
        />
      )}

      {tab === 'customers' && (
        <DataTable
          data={customers}
          loading={loading}
          searchPlaceholder="Search customer, phone, GSTIN, state..."
          searchKeys={['name', 'phone', 'gstin', 'state', 'address', 'customerType']}
          filters={[
            {
              key: 'customerType',
              label: 'Type',
              options: Object.entries(CUSTOMER_TYPE_LABELS).map(([value, label]) => ({ value, label })),
            },
          ]}
          emptyTitle={loading ? 'Loading customers...' : 'No customers found'}
          emptyDescription={loading ? 'Fetching customer directory from MongoDB.' : 'Add retail, B2B, or wholesale customers.'}
          columns={[
            {
              key: 'name',
              label: 'Customer',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.name}</div>
                  <div className="text-[11.5px] text-slate-500">
                    {CUSTOMER_TYPE_LABELS[r.customerType] || r.customerType}
                    {r.state ? ` · ${r.state}` : ''}
                    {r.address ? ` · ${r.address}` : ''}
                  </div>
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
                <div className="tabular-nums">
                  <span className={r.balance > 0 ? 'font-semibold text-red-700' : 'text-slate-600'}>
                    {r.balance < 0 ? `${formatINR(Math.abs(r.balance))} CR` : formatINR(r.balance)}
                  </span>
                  {r.refundableBalance > 0 && (
                    <div className="text-[11px] font-semibold text-emerald-700">
                      Refund Due: {formatINR(r.refundableBalance)} CR
                    </div>
                  )}
                </div>
              ),
            },
            actionCol('customers', 'Customer'),
          ].filter(Boolean)}
        />
      )}

      {tab === 'suppliers' && (
        <DataTable
          data={suppliers}
          loading={loading}
          searchPlaceholder="Search supplier, contact, phone, GSTIN, state..."
          searchKeys={['name', 'contactPerson', 'phone', 'gstin', 'state']}
          emptyTitle={loading ? 'Loading suppliers...' : 'No suppliers found'}
          emptyDescription={loading ? 'Fetching supplier directory from MongoDB.' : 'Add mobile distributors and OEM suppliers.'}
          columns={[
            {
              key: 'name',
              label: 'Supplier',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.name}</div>
                  <div className="text-[11.5px] text-slate-500">
                    {r.contactPerson || 'Primary Contact'}
                    {r.state ? ` · ${r.state}` : ''}
                  </div>
                </div>
              ),
            },
            { key: 'phone', label: 'Phone', cellClassName: 'font-mono text-[12.5px]' },
            {
              key: 'gstin',
              label: 'GSTIN',
              render: (r) => <span className="font-mono text-[12px] text-slate-600">{r.gstin || 'Unregistered'}</span>,
            },
            { key: 'paymentTerms', label: 'Terms', render: (r) => r.paymentTerms || '-' },
            {
              key: 'balance',
              label: 'Payable',
              align: 'right',
              render: (r) => (
                <span className={r.balance > 0 ? 'font-semibold text-amber-700' : 'text-slate-600'}>
                  {r.balance < 0 ? `${formatINR(Math.abs(r.balance))} CR` : formatINR(r.balance)}
                </span>
              ),
            },
            actionCol('suppliers', 'Supplier'),
          ].filter(Boolean)}
        />
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving && !quickBrandOpen && !quickCatOpen) setModalOpen(false);
        }}
        title={`${editing ? 'Edit' : 'Add'} ${tab === 'products' ? 'Product' : tab.slice(0, -1).replace(/^./, (c) => c.toUpperCase())}`}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="master-form"
              disabled={saving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Changes'}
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
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[12px] font-medium text-slate-700">Brand *</label>
                  {canCreateBrand && (
                    <button
                      type="button"
                      onClick={openQuickBrand}
                      className="text-[12px] font-semibold text-[#2563EB] hover:underline cursor-pointer shrink-0"
                    >
                      + Add Brand
                    </button>
                  )}
                </div>
                <Select
                  value={form.brandId || ''}
                  onChange={(e) => setForm({ ...form, brandId: e.target.value })}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Brand --</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
                {brands.length === 0 && !canCreateBrand && (
                  <p className="mt-1 text-[11px] text-amber-700">Create a brand first in the Brands tab.</p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[12px] font-medium text-slate-700">Category *</label>
                  {canCreateCategory && (
                    <button
                      type="button"
                      onClick={openQuickCategory}
                      className="text-[12px] font-semibold text-[#2563EB] hover:underline cursor-pointer shrink-0"
                    >
                      + Add Category
                    </button>
                  )}
                </div>
                <Select
                  value={form.categoryId || ''}
                  onChange={(e) => {
                    const cat = categories.find((c) => c.id === e.target.value);
                    setForm({
                      ...form,
                      categoryId: e.target.value,
                      hsn: cat?.defaultHsn || form.hsn,
                      gstRate: cat?.defaultGst ?? form.gstRate,
                      trackImei: cat ? Boolean(cat.trackImei) : form.trackImei,
                    });
                  }}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Category --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
                {categories.length === 0 && !canCreateCategory && (
                  <p className="mt-1 text-[11px] text-amber-700">Create a category first in the Categories tab.</p>
                )}
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">HSN Code</label>
                <input
                  type="text"
                  value={form.hsn || ''}
                  onChange={(e) => setForm({ ...form, hsn: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">GST Rate (%)</label>
                <Select
                  value={form.gstRate ?? 18}
                  onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}%</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Purchase Price (Excl. GST) *</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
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
                  step="0.01"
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
                  step="0.01"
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
              {!form.trackImei && !editing && (
                <div>
                  <label className="block text-[12px] font-medium text-slate-700 mb-1">Opening Stock Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={form.currentStock ?? 0}
                    onChange={(e) => setForm({ ...form, currentStock: e.target.value })}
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
              {editing && (
                <div className="sm:col-span-2 flex items-center gap-2">
                  <input
                    id="productActive"
                    type="checkbox"
                    checked={form.isActive !== false}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <label htmlFor="productActive" className="text-[13px] text-slate-700">
                    Active SKU (available for new purchases and billing)
                  </label>
                </div>
              )}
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
              <div className="flex items-center gap-2 pt-1">
                <input
                  id="brandActive"
                  type="checkbox"
                  checked={form.isActive !== false}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <label htmlFor="brandActive" className="text-[13px] text-slate-700">Active brand</label>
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
                <Select
                  value={form.type || 'accessory'}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(CATEGORY_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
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
                <Select
                  value={form.defaultGst ?? 18}
                  onChange={(e) => setForm({ ...form, defaultGst: Number(e.target.value) })}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}%</option>
                  ))}
                </Select>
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
                  inputMode="numeric"
                  maxLength={10}
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  placeholder="10-digit phone number"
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
                  placeholder="24AABCS1429B1Z5"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">State (GST Supply Code)</label>
                <Select
                  value={form.stateCode || defaultState.code}
                  onChange={(e) => setForm({ ...form, stateCode: e.target.value })}
                  className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                  ))}
                </Select>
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
                  <Select
                    value={form.customerType || 'retail'}
                    onChange={(e) => setForm({ ...form, customerType: e.target.value })}
                    className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(CUSTOMER_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </Select>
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
                  step="0.01"
                  value={form.openingBalance ?? 0}
                  onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Quick Add Brand Modal (inside Product form) */}
      <Modal
        open={quickBrandOpen}
        onClose={() => {
          if (!quickBrandSaving) setQuickBrandOpen(false);
        }}
        title="Quick Add Brand"
        size="sm"
        zClassName="z-[70]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuickBrandOpen(false)}
              disabled={quickBrandSaving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="quick-brand-form"
              disabled={quickBrandSaving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer disabled:opacity-60"
            >
              {quickBrandSaving ? 'Adding...' : 'Add Brand'}
            </button>
          </>
        }
      >
        <form id="quick-brand-form" onSubmit={handleQuickBrandSubmit} className="space-y-3.5">
          {quickBrandError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {quickBrandError}
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Brand Name *</label>
            <input
              type="text"
              value={quickBrand.name}
              onChange={(e) => setQuickBrand({ ...quickBrand, name: e.target.value })}
              placeholder="e.g. Samsung"
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Country of Origin</label>
            <input
              type="text"
              value={quickBrand.origin}
              onChange={(e) => setQuickBrand({ ...quickBrand, origin: e.target.value })}
              placeholder="e.g. South Korea"
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Service Center Helpline</label>
            <input
              type="text"
              value={quickBrand.supportContact}
              onChange={(e) => setQuickBrand({ ...quickBrand, supportContact: e.target.value })}
              placeholder="e.g. 1800-40-7267864"
              className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>

      {/* Quick Add Category Modal (inside Product form) */}
      <Modal
        open={quickCatOpen}
        onClose={() => {
          if (!quickCatSaving) setQuickCatOpen(false);
        }}
        title="Quick Add Category"
        size="sm"
        zClassName="z-[70]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuickCatOpen(false)}
              disabled={quickCatSaving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="quick-category-form"
              disabled={quickCatSaving}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer disabled:opacity-60"
            >
              {quickCatSaving ? 'Adding...' : 'Add Category'}
            </button>
          </>
        }
      >
        <form id="quick-category-form" onSubmit={handleQuickCategorySubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {quickCatError && (
            <div className="sm:col-span-2 text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {quickCatError}
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Category Name *</label>
            <input
              type="text"
              value={quickCat.name}
              onChange={(e) => setQuickCat({ ...quickCat, name: e.target.value })}
              placeholder="e.g. Smartphones"
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Type</label>
            <Select
              value={quickCat.type}
              onChange={(e) => setQuickCat({ ...quickCat, type: e.target.value })}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {Object.entries(CATEGORY_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Default HSN</label>
            <input
              type="text"
              value={quickCat.defaultHsn}
              onChange={(e) => setQuickCat({ ...quickCat, defaultHsn: e.target.value })}
              className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Default GST (%)</label>
            <Select
              value={quickCat.defaultGst}
              onChange={(e) => setQuickCat({ ...quickCat, defaultGst: Number(e.target.value) })}
              className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
            >
              {[0, 5, 12, 18, 28].map((r) => (
                <option key={r} value={r}>{r}%</option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2 sm:pt-5">
            <input
              id="quickCatTrack"
              type="checkbox"
              checked={Boolean(quickCat.trackImei)}
              onChange={(e) => setQuickCat({ ...quickCat, trackImei: e.target.checked })}
              className="rounded border-slate-300"
            />
            <label htmlFor="quickCatTrack" className="text-[13px] text-slate-700">Track IMEI by default</label>
          </div>
        </form>
      </Modal>
    </div>
  );
}
