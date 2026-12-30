import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Eye,
  Pencil,
  Download,
  RotateCcw,
  Ban,
  CheckCircle2,
  UserPlus,
  RefreshCw,
  ArrowUpRight,
  Wallet,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { api } from '../../services/api';
import { formatDate, formatINR, INDIAN_STATES, round2, todayISO } from '../../utils/format';
import { calculateDocumentTotals } from '../../utils/gst';
import { downloadInvoicePDF } from '../../utils/pdfInvoice';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusText } from '../../components/ui/StatusText';
import { Modal } from '../../components/ui/Modal';
import { InvoicePreviewModal } from '../../components/invoice/InvoicePreview';
import { Select } from '../../components/ui/Select';

const PAYMENT_MODES = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
];

const PAYMENT_MODE_LABELS = {
  upi: 'UPI',
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  other: 'Other',
};

const CUSTOMER_TYPE_LABELS = {
  retail: 'Retail',
  b2b: 'B2B',
  wholesale: 'Wholesale',
  walkin: 'Walk-in',
};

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

function getStateCodeByName(stateName, fallback = '24') {
  if (!stateName) return fallback;
  const matched = INDIAN_STATES.find(
    (s) => s.name.toLowerCase() === String(stateName).trim().toLowerCase()
  );
  return matched?.code || fallback;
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

function emptyDraft(defaultCustomer, defaultStateCode = '24', invoiceNumber = '') {
  return {
    id: null,
    invoiceNumber,
    date: todayISO(),
    customerId: defaultCustomer?.id || '',
    placeOfSupplyStateCode: getStateCodeByName(defaultCustomer?.state, defaultStateCode),
    paymentMode: 'upi',
    extraDiscount: 0,
    initialPaid: '',
    notes: '',
    items: [],
  };
}

function mapSaleDetailToPreview(sale, shopSettings) {
  const customerObj = sale.customerId && typeof sale.customerId === 'object' ? sale.customerId : null;
  const customerStateCode = getStateCodeByName(customerObj?.state || sale.customerState, shopSettings.stateCode);
  const itemsForCalc = (sale.items || []).map((it) => ({
    productId: String(it.productId?._id || it.productId || ''),
    productName: it.productId?.name || 'Product',
    variant: it.productId?.variant || '',
    hsnCode: it.productId?.hsn || '8517',
    qty: Number(it.quantity) || 1,
    unitPrice: Number(it.unitPrice) || 0,
    discount: Number(it.discount) || 0,
    gstRate: Number(it.gstRate ?? 18),
    trackImei: Boolean(it.productId?.trackImei),
    imeis: (it.imeis || []).map((im) => im?.imeiNumber || im).filter(Boolean),
  }));

  const totals = calculateDocumentTotals(
    itemsForCalc,
    shopSettings.stateCode,
    customerStateCode,
    sale.discount || 0
  );
  // Ensure grandTotal aligns if backend already persisted decimal-precise total
  if (typeof sale.grandTotal === 'number') {
    totals.grandTotal = round2(sale.grandTotal);
  }

  const paidAmount = Number(sale.paidAmount) || 0;
  const returnedAmount = Number(sale.returnedAmount) || 0;
  const balanceAmount =
    sale.netBalanceAmount !== undefined
      ? Number(sale.netBalanceAmount)
      : Math.max(0, round2(Math.max(0, totals.grandTotal - returnedAmount) - paidAmount));

  return {
    invoice: {
      ...sale,
      id: String(sale._id || sale.id),
      date: sale.invoiceDate ? String(sale.invoiceDate).slice(0, 10) : todayISO(),
      status: sale.status === 'completed' ? 'confirmed' : sale.status,
      paymentMode: PAYMENT_MODE_LABELS[sale.paymentMode] || sale.paymentMode || 'Manual',
      placeOfSupplyStateCode: customerStateCode,
      customerName: customerObj?.name || sale.customerName || 'Walk-in Customer',
      customerPhone: customerObj?.phone || sale.customerPhone || '',
    },
    customer: customerObj
      ? {
          ...customerObj,
          id: String(customerObj._id),
          stateCode: customerStateCode,
        }
      : null,
    totals,
    paidAmount,
    balanceAmount,
    isUnsaved: false,
  };
}

export function SalesPage() {
  const { state: erpState, currentUser, moduleSubIntent, clearIntent, can, hasPermission, refreshDashboard, requestConfirm, notify } = useERP();

  const canReadSales = hasPermission('sales', 'read');
  const canCreateSales = hasPermission('sales', 'create');
  const canEditSales = hasPermission('sales', 'update');
  const canReadReturns = hasPermission('sales_return', 'read');
  const canCreateReturn = hasPermission('sales_return', 'create');
  const canReadProducts = hasPermission('product', 'read');
  const canReadCategories = hasPermission('category', 'read');
  const canReadCustomers = hasPermission('customer', 'read');
  const canCreateCustomer = hasPermission('customer', 'create');
  const canReadImeis = hasPermission('imei', 'read');
  const canReadTenant = hasPermission('tenant', 'read');
  const canReadTenantSetting = hasPermission('tenant_setting', 'read');
  const canCreatePayment = hasPermission('payment', 'create');
  const canReadPayments = hasPermission('payment', 'read');
  const canReadDashboard = hasPermission('dashboard', 'read');

  const [tab, setTab] = useState('invoices');
  const [sales, setSales] = useState([]);
  const [salesReturns, setSalesReturns] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [availableImeis, setAvailableImeis] = useState([]);
  const [tenantProfile, setTenantProfile] = useState(null);
  const [tenantSetting, setTenantSetting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [posSearch, setPosSearch] = useState('');
  const [posCategory, setPosCategory] = useState('all');
  const [cart, setCart] = useState(() => emptyDraft(null, '24', ''));
  const [savingCart, setSavingCart] = useState(false);

  const [previewData, setPreviewData] = useState(null);

  const [returnInv, setReturnInv] = useState(null);
  const [returnError, setReturnError] = useState('');
  const [returnSaving, setReturnSaving] = useState(false);
  const [returnForm, setReturnForm] = useState({
    returnNumber: '',
    date: todayISO(),
    reason: '',
    selectedImeis: {},
    qtyMap: {},
    refundNow: true,
    refundAmount: '',
    refundAmountTouched: false,
    refundPaymentMode: 'upi',
    refundReference: '',
  });

  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundError, setRefundError] = useState('');
  const [refundSaving, setRefundSaving] = useState(false);
  const [refundForm, setRefundForm] = useState({
    paymentNumber: '',
    customerId: '',
    salesReturnId: '',
    date: todayISO(),
    amount: '',
    paymentMode: 'upi',
    reference: '',
    notes: '',
  });

  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustSaving, setQuickCustSaving] = useState(false);
  const [quickCust, setQuickCust] = useState({
    name: '',
    phone: '',
    gstin: '',
    city: '',
    stateCode: '24',
  });

  const shopSettings = useMemo(() => {
    const t = tenantProfile || erpState?.tenant || {};
    const stateName = t.state || 'Gujarat';
    const stateCode = getStateCodeByName(stateName, '24');
    return {
      shopName: t.businessName || 'SmartTech Mobile',
      address: t.address || 'Store Counter',
      city: '',
      state: stateName,
      pincode: '',
      phone: t.phone || '-',
      email: t.email || '-',
      gstin: t.gstin || 'Unregistered',
      pan: '',
      stateCode,
      financialYear: '2026-27',
      invoicePrefix: tenantSetting?.invoicePrefix || 'ST/26-27/',
      terms: tenantSetting?.invoiceTerms || 'Goods once sold will be replaced/serviced as per brand warranty terms.',
    };
  }, [tenantProfile, tenantSetting, erpState?.tenant]);

  const loadSalesData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [
        salesRes,
        returnsRes,
        prodsRes,
        catsRes,
        custsRes,
        imeisRes,
        tenantSettled,
        settingSettled,
      ] = await Promise.allSettled([
        canReadSales ? fetchAllPages(api.sales) : Promise.resolve([]),
        canReadReturns ? fetchAllPages(api.salesReturns) : Promise.resolve([]),
        canReadProducts ? fetchAllPages(api.products) : Promise.resolve([]),
        canReadCategories ? fetchAllPages(api.categories) : Promise.resolve([]),
        canReadCustomers ? fetchAllPages(api.customers) : Promise.resolve([]),
        canReadImeis ? fetchAllPages(api.imeis, { status: 'in_stock' }) : Promise.resolve([]),
        canReadTenant ? api.tenant.get() : Promise.resolve(null),
        canReadTenantSetting ? api.tenantSettings.get() : Promise.resolve(null),
      ]);

      const primaryErrors = [];
      if (canReadSales && salesRes.status === 'rejected' && salesRes.reason?.status !== 403) {
        primaryErrors.push(extractApiError(salesRes.reason, 'Failed to load sales invoices.'));
      }
      if (canReadReturns && returnsRes.status === 'rejected' && returnsRes.reason?.status !== 403) {
        primaryErrors.push(extractApiError(returnsRes.reason, 'Failed to load sales returns.'));
      }
      if (primaryErrors.length > 0) {
        setLoadError(primaryErrors[0]);
      }

      const saleRows = salesRes.status === 'fulfilled' ? salesRes.value || [] : [];
      const returnRows = returnsRes.status === 'fulfilled' ? returnsRes.value || [] : [];
      const prodRows = prodsRes.status === 'fulfilled' ? prodsRes.value || [] : [];
      const catRows = catsRes.status === 'fulfilled' ? catsRes.value || [] : [];
      const custRows = custsRes.status === 'fulfilled' ? custsRes.value || [] : [];
      const imeiRows = imeisRes.status === 'fulfilled' ? imeisRes.value || [] : [];
      const tenantRes = tenantSettled.status === 'fulfilled' ? tenantSettled.value : null;
      const settingRes = settingSettled.status === 'fulfilled' ? settingSettled.value : null;

      const normCusts = custRows.map((c) => ({
        ...c,
        id: String(c._id),
        customerType: c.customerType || 'retail',
        state: c.state || '',
      }));

      setSales(
        saleRows.map((s) => ({
          ...s,
          id: String(s._id),
          customerId: String(s.customerId?._id || s.customerId || ''),
          customerName: s.customerName || s.customerId?.name || 'Walk-in Customer',
          customerPhone: s.customerPhone || s.customerId?.phone || '',
          customerState: s.customerState || s.customerId?.state || '',
          date: s.invoiceDate ? String(s.invoiceDate).slice(0, 10) : '',
          grandTotal: Number(s.grandTotal || 0),
          paidAmount: Number(s.paidAmount || 0),
          returnedAmount: Number(s.returnedAmount || 0),
          refundedAmount: Number(s.refundedAmount || 0),
          refundableAmount: Number(s.refundableAmount || 0),
          netBalanceAmount: Number(s.netBalanceAmount ?? s.balanceAmount ?? 0),
          payLabel: s.payLabel || 'Unpaid',
          paymentMode: s.paymentMode || null,
        }))
      );

      setSalesReturns(
        returnRows.map((sr) => ({
          ...sr,
          id: String(sr._id),
          salesId: String(sr.salesId?._id || sr.salesId || ''),
          invoiceNumber: sr.invoiceNumber || sr.salesId?.invoiceNumber || '-',
          customerId: String(sr.customerId || sr.salesId?.customerId?._id || sr.salesId?.customerId || ''),
          customerName: sr.customerName || sr.salesId?.customerId?.name || '-',
          date: sr.returnDate ? String(sr.returnDate).slice(0, 10) : '',
          grandTotal: Number(sr.grandTotal || 0),
          refundedAmount: Number(sr.refundedAmount || 0),
          refundableAmount: Number(sr.refundableAmount || 0),
        }))
      );

      setProducts(
        prodRows.map((p) => ({
          ...p,
          id: String(p._id),
          categoryId: String(p.categoryId?._id || p.categoryId || ''),
          hsn: p.hsn || '8517',
          variant: p.variant || '',
          sellingPrice: Number(p.sellingPrice ?? 0),
          gstRate: Number(p.gstRate ?? 18),
          currentStock: Number(p.currentStock ?? 0),
          reorderLevel: Number(p.reorderLevel ?? 0),
          trackImei: Boolean(p.trackImei),
          isActive: p.isActive !== false,
        }))
      );

      setCategories(catRows.map((c) => ({ ...c, id: String(c._id) })));
      setCustomers(normCusts);
      setAvailableImeis(
        imeiRows.map((im) => ({
          ...im,
          id: String(im._id),
          productId: im.productId || String(im.purchaseItemId?.productId?._id || im.purchaseItemId?.productId || ''),
          imeiNumber: im.imeiNumber || '',
        }))
      );

      if (tenantRes?.data) setTenantProfile(tenantRes.data);
      if (settingRes?.data) setTenantSetting(settingRes.data);
    } catch (err) {
      if (err?.status !== 403) {
        setLoadError(extractApiError(err, 'Failed to load sales & billing data from database.'));
      }
    } finally {
      setLoading(false);
    }
  }, [
    canReadSales,
    canReadReturns,
    canReadProducts,
    canReadCategories,
    canReadCustomers,
    canReadImeis,
    canReadTenant,
    canReadTenantSetting,
  ]);

  useEffect(() => {
    loadSalesData();
  }, [loadSalesData]);

  const startNewPOS = useCallback(
    (custList = customers, saleList = sales) => {
      const prefix = shopSettings.invoicePrefix || 'ST/26-27/';
      setCart(
        emptyDraft(
          custList[0] || null,
          shopSettings.stateCode,
          nextDocNumber(prefix, saleList, 'invoiceNumber')
        )
      );
      setTab('pos');
    },
    [customers, sales, shopSettings.invoicePrefix, shopSettings.stateCode]
  );

  const openInvoicePreviewById = useCallback(
    async (saleId) => {
      try {
        const res = await api.sales.getById(saleId);
        if (res?.data) {
          setPreviewData(mapSaleDetailToPreview(res.data, shopSettings));
        }
      } catch (err) {
        notify(extractApiError(err, 'Failed to load invoice details.'), 'error');
      }
    },
    [shopSettings, notify]
  );

  useEffect(() => {
    if (!moduleSubIntent || loading) return;
    if (moduleSubIntent === 'new_pos') {
      if (canCreateSales) {
        startNewPOS(customers, sales);
      }
      clearIntent();
    } else if (moduleSubIntent.viewInvoiceId) {
      if (canReadSales) {
        openInvoicePreviewById(moduleSubIntent.viewInvoiceId);
      }
      clearIntent();
    }
  }, [moduleSubIntent, loading, customers, sales, canCreateSales, canReadSales, startNewPOS, openInvoicePreviewById, clearIntent]);

  useEffect(() => {
    if (loading || tab !== 'pos' || cart.id || cart.items.length > 0 || cart.invoiceNumber) {
      return;
    }
    const prefix = shopSettings.invoicePrefix || 'ST/26-27/';
    setCart(
      emptyDraft(
        customers[0] || null,
        shopSettings.stateCode,
        nextDocNumber(prefix, sales, 'invoiceNumber')
      )
    );
  }, [loading, tab, cart.id, cart.items.length, cart.invoiceNumber, customers, sales, shopSettings.invoicePrefix, shopSettings.stateCode]);

  const availableImeisByProduct = useMemo(() => {
    const map = new Map();
    availableImeis.forEach((im) => {
      if (im.status === 'in_stock' && im.productId) {
        const arr = map.get(im.productId) || [];
        arr.push(im);
        map.set(im.productId, arr);
      }
    });
    return map;
  }, [availableImeis]);

  const posCatalog = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isActive)
      .filter((p) => posCategory === 'all' || p.categoryId === posCategory)
      .map((p) => ({
        ...p,
        liveStock: p.currentStock,
        availImeis: availableImeisByProduct.get(p.id) || [],
      }))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.variant || '').toLowerCase().includes(q) ||
          p.availImeis.some((im) => im.imeiNumber.includes(q))
        );
      });
  }, [products, availableImeisByProduct, posSearch, posCategory]);

  const selectedCustomer = customers.find((c) => c.id === cart.customerId);
  const selectedCustomerStateCode = getStateCodeByName(selectedCustomer?.state, shopSettings.stateCode);

  const cartTotals = useMemo(
    () =>
      calculateDocumentTotals(
        cart.items,
        shopSettings.stateCode,
        cart.placeOfSupplyStateCode || selectedCustomerStateCode,
        cart.extraDiscount
      ),
    [cart.items, cart.placeOfSupplyStateCode, cart.extraDiscount, selectedCustomerStateCode, shopSettings.stateCode]
  );

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const getProductRemainingStock = useCallback(
    (productId, fallbackTrackImei = false) => {
      const prod = productById.get(productId);
      const availImeis = availableImeisByProduct.get(productId) || [];
      if (prod?.trackImei || fallbackTrackImei) {
        return prod ? Math.max(0, Math.min(Number(prod.currentStock ?? 0), availImeis.length)) : availImeis.length;
      }
      return Math.max(0, Number(prod?.currentStock ?? 0));
    },
    [productById, availableImeisByProduct]
  );

  const getLineMaxStock = useCallback(
    (items, idx) => {
      const target = items[idx];
      if (!target) return 0;
      const totalAvail = getProductRemainingStock(target.productId, target.trackImei);
      const usedInOtherLines = items.reduce((sum, it, i) => {
        if (i === idx || it.productId !== target.productId) return sum;
        return sum + Math.max(0, parseInt(it.qty, 10) || 0);
      }, 0);
      return Math.max(0, totalAvail - usedInOtherLines);
    },
    [getProductRemainingStock]
  );

  const addProductToCart = (prod) => {
    const availStock = getProductRemainingStock(prod.id, prod.trackImei);
    if (availStock <= 0) {
      notify(`${prod.name} is currently out of stock.`, 'error');
      return;
    }

    const existingIdx = cart.items.findIndex((it) => it.productId === prod.id);
    if (existingIdx >= 0) {
      const curItem = cart.items[existingIdx];
      const curQty = Math.max(0, parseInt(curItem.qty, 10) || 0);
      const totalForProd = cart.items.reduce(
        (sum, it) => (it.productId === prod.id ? sum + Math.max(0, parseInt(it.qty, 10) || 0) : sum),
        0
      );
      if (totalForProd + 1 > availStock) {
        notify(`Only ${availStock} unit(s) remaining in stock for ${prod.name}.`, 'error');
        return;
      }

      if (!prod.trackImei) {
        setCart((prev) => ({
          ...prev,
          items: prev.items.map((it, i) => (i === existingIdx ? { ...it, qty: curQty + 1 } : it)),
        }));
        return;
      }

      const nextAvail = prod.availImeis.find((im) => !(curItem.imeiIds || []).includes(im.id));
      if (!nextAvail) {
        notify(`No more in-stock IMEIs available for ${prod.name}.`, 'error');
        return;
      }
      setCart((prev) => ({
        ...prev,
        items: prev.items.map((it, i) =>
          i === existingIdx ? { ...it, qty: curQty + 1, imeiIds: [...(it.imeiIds || []), nextAvail.id] } : it
        ),
      }));
      return;
    }

    const firstImei = prod.trackImei ? prod.availImeis[0] : null;
    if (prod.trackImei && !firstImei) {
      notify(`No in-stock IMEIs available for ${prod.name}.`, 'error');
      return;
    }

    setCart((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: prod.id,
          productName: prod.name,
          variant: prod.variant || '',
          hsnCode: prod.hsn || '8517',
          qty: 1,
          unitPrice: prod.sellingPrice || 0,
          discount: 0,
          discountType: 'flat',
          gstRate: prod.gstRate ?? 18,
          trackImei: Boolean(prod.trackImei),
          imeiIds: firstImei ? [firstImei.id] : [],
        },
      ],
    }));
  };

  const updateCartLine = (idx, patch) => {
    const currentItem = cart.items[idx];
    if (!currentItem) return;

    let normalizedPatch = patch;
    if (patch.qty !== undefined) {
      if (patch.qty === '') {
        normalizedPatch = { ...patch, qty: '' };
      } else {
        const parsed = parseInt(patch.qty, 10);
        const maxStock = getLineMaxStock(cart.items, idx);
        let nextQty = Number.isFinite(parsed) ? Math.max(1, parsed) : 1;
        if (maxStock <= 0) {
          notify(`"${currentItem.productName}" has no remaining stock available.`, 'error');
          nextQty = 1;
        } else if (nextQty > maxStock) {
          notify(`Only ${maxStock} unit(s) remaining in stock for "${currentItem.productName}".`, 'error');
          nextQty = maxStock;
        }
        normalizedPatch = { ...patch, qty: nextQty };
      }
    }

    setCart((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...normalizedPatch };
        if (next.trackImei && normalizedPatch.qty !== undefined && normalizedPatch.qty !== '') {
          const targetLen = Math.max(1, Number(normalizedPatch.qty) || 1);
          const cur = [...(next.imeiIds || [])];
          while (cur.length < targetLen) cur.push('');
          next.imeiIds = cur.slice(0, targetLen);
        }
        return next;
      }),
    }));
  };

  const handleDownloadPdf = async (row) => {
    try {
      const res = await api.sales.getById(row.id);
      if (!res?.data) return;
      const preview = mapSaleDetailToPreview(res.data, shopSettings);
      downloadInvoicePDF({
        invoice: preview.invoice,
        customer: preview.customer,
        settings: shopSettings,
        totals: preview.totals,
        paidAmount: preview.paidAmount,
        balanceAmount: preview.balanceAmount,
      });
    } catch (err) {
      notify(extractApiError(err, 'Failed to download invoice PDF.'), 'error');
    }
  };

  const previewCurrentCart = () => {
    if (!cart.items.length) {
      notify('Add at least one item to preview the invoice.', 'error');
      return;
    }
    const imeiLabelMap = new Map(availableImeis.map((im) => [im.id, im.imeiNumber]));
    const itemsWithImeiStrings = cart.items.map((it) => ({
      ...it,
      imeis: (it.imeiIds || []).map((id) => imeiLabelMap.get(id) || '').filter(Boolean),
    }));
    const previewTotals = calculateDocumentTotals(
      itemsWithImeiStrings,
      shopSettings.stateCode,
      cart.placeOfSupplyStateCode || selectedCustomerStateCode,
      cart.extraDiscount
    );
    const fakeInv = {
      ...cart,
      invoiceNumber: cart.invoiceNumber || 'DRAFT-PREVIEW',
      customerName: selectedCustomer?.name || 'Walk-in Customer',
      customerPhone: selectedCustomer?.phone || '',
      paymentMode: PAYMENT_MODE_LABELS[cart.paymentMode] || 'UPI',
      status: 'draft',
    };
    const paid = cart.initialPaid === '' ? previewTotals.grandTotal : Math.max(0, Number(cart.initialPaid) || 0);
    setPreviewData({
      invoice: fakeInv,
      customer: selectedCustomer
        ? { ...selectedCustomer, stateCode: getStateCodeByName(selectedCustomer.state, shopSettings.stateCode) }
        : null,
      totals: previewTotals,
      paidAmount: Math.min(paid, previewTotals.grandTotal),
      balanceAmount: Math.max(0, previewTotals.grandTotal - paid),
      isUnsaved: true,
    });
  };

  const submitCart = async (targetStatus) => {
    if (!cart.customerId) {
      notify('Please select or add a customer.', 'error');
      return;
    }
    if (!cart.items.length) {
      notify('Add at least one item to the bill.', 'error');
      return;
    }

    const invoiceNumber =
      String(cart.invoiceNumber || '').trim().toUpperCase() ||
      nextDocNumber(shopSettings.invoicePrefix || 'ST/26-27/', sales, 'invoiceNumber');

    if (targetStatus === 'completed') {
      const requestedQtyByProduct = new Map();
      const seenImeiIds = new Set();
      for (const it of cart.items) {
        const qty = parseInt(it.qty, 10);
        if (!Number.isFinite(qty) || qty < 1) {
          notify(`Enter a valid quantity (at least 1) for "${it.productName}".`, 'error');
          return;
        }
        const availStock = getProductRemainingStock(it.productId, it.trackImei);
        const totalRequested = (requestedQtyByProduct.get(it.productId) || 0) + qty;
        requestedQtyByProduct.set(it.productId, totalRequested);
        if (totalRequested > availStock) {
          notify(
            availStock > 0
              ? `Only ${availStock} unit(s) remaining in stock for "${it.productName}".`
              : `"${it.productName}" is out of stock.`,
            'error'
          );
          return;
        }
        if (it.trackImei) {
          const chosen = (it.imeiIds || []).slice(0, qty).filter(Boolean);
          if (chosen.length !== qty) {
            notify(`Select ${qty} in-stock IMEI serial(s) for "${it.productName}".`, 'error');
            return;
          }
          for (const id of chosen) {
            if (seenImeiIds.has(id)) {
              notify('Duplicate IMEI selected on the invoice.', 'error');
              return;
            }
            seenImeiIds.add(id);
          }
        }
      }
    }

    const payload = {
      customerId: cart.customerId,
      invoiceNumber,
      invoiceDate: cart.date || todayISO(),
      discount: Math.max(0, Number(cart.extraDiscount) || 0),
      paidAmount: 0,
      status: targetStatus,
      items: cart.items.map((it) => {
        const quantity = Math.max(1, parseInt(it.qty, 10) || 1);
        return {
          productId: it.productId,
          quantity,
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
          discount: Math.max(0, Number(it.discount) || 0),
          gstRate: Number(it.gstRate ?? 18),
          imeiIds:
            targetStatus === 'completed' && it.trackImei
              ? (it.imeiIds || []).slice(0, quantity).filter(Boolean)
              : [],
        };
      }),
    };

    const collectedVal =
      canCreatePayment && targetStatus === 'completed'
        ? cart.initialPaid === ''
          ? cartTotals.grandTotal
          : Math.max(0, Number(cart.initialPaid) || 0)
        : 0;

    setSavingCart(true);
    try {
      const res = cart.id
        ? await api.sales.update(cart.id, payload)
        : await api.sales.create(payload);
      const savedSale = res?.data;

      if (targetStatus === 'completed' && collectedVal > 0 && savedSale?._id) {
        const allocAmount = round2(Math.min(collectedVal, Number(savedSale.grandTotal || 0)));
        if (allocAmount > 0) {
          try {
            await api.payments.create({
              paymentType: 'receipt',
              partyType: 'Customer',
              partyId: savedSale.customerId,
              paymentNumber: `REC-${Date.now().toString(36).toUpperCase()}`,
              paymentDate: cart.date || todayISO(),
              amount: round2(collectedVal),
              paymentMode: cart.paymentMode || 'upi',
              reference: savedSale.invoiceNumber,
              notes: cart.notes ? String(cart.notes).trim() : `Receipt against ${savedSale.invoiceNumber}`,
              status: 'completed',
              allocations: [
                {
                  invoiceType: 'Sales',
                  invoiceId: savedSale._id,
                  allocatedAmount: allocAmount,
                },
              ],
            });
          } catch (payErr) {
            notify(
              `Invoice ${savedSale.invoiceNumber} created, but payment receipt failed: ${extractApiError(payErr)}`,
              'error'
            );
          }
        }
      }

      notify(
        targetStatus === 'draft'
          ? `Draft invoice ${savedSale?.invoiceNumber || ''} saved.`
          : `Invoice ${savedSale?.invoiceNumber || ''} generated successfully.`,
        'success'
      );

      await loadSalesData();

      if (targetStatus === 'completed' && savedSale?._id) {
        await openInvoicePreviewById(savedSale._id);
        setCart(emptyDraft(customers[0] || null, shopSettings.stateCode, nextDocNumber(shopSettings.invoicePrefix || 'ST/26-27/', sales, 'invoiceNumber')));
      } else {
        setTab('invoices');
      }
    } catch (err) {
      notify(extractApiError(err, 'Failed to save invoice.'), 'error');
    } finally {
      setSavingCart(false);
    }
  };

  const loadDraftIntoPOS = async (row) => {
    try {
      const res = await api.sales.getById(row.id);
      const inv = res?.data;
      if (!inv) return;
      const custState = inv.customerId?.state || inv.customerState;
      setCart({
        id: String(inv._id),
        invoiceNumber: inv.invoiceNumber,
        date: inv.invoiceDate ? String(inv.invoiceDate).slice(0, 10) : todayISO(),
        customerId: String(inv.customerId?._id || inv.customerId || ''),
        placeOfSupplyStateCode: getStateCodeByName(custState, shopSettings.stateCode),
        paymentMode: 'upi',
        extraDiscount: Number(inv.discount) || 0,
        initialPaid: '',
        notes: '',
        items: (inv.items || []).map((it) => {
          const trackImei = Boolean(it.productId?.trackImei);
          const qty = Number(it.quantity) || 1;
          const availForProd = availableImeisByProduct.get(String(it.productId?._id || it.productId)) || [];
          return {
            productId: String(it.productId?._id || it.productId || ''),
            productName: it.productId?.name || 'Product',
            variant: it.productId?.variant || '',
            hsnCode: it.productId?.hsn || '8517',
            qty,
            unitPrice: Number(it.unitPrice) || 0,
            discount: Number(it.discount) || 0,
            discountType: 'flat',
            gstRate: Number(it.gstRate ?? 18),
            trackImei,
            imeiIds: trackImei ? availForProd.slice(0, qty).map((im) => im.id) : [],
          };
        }),
      });
      setPreviewData(null);
      setTab('pos');
    } catch (err) {
      notify(extractApiError(err, 'Failed to load draft invoice.'), 'error');
    }
  };

  const handleConfirmSavedDraftFromPreview = async (draftInv) => {
    try {
      const requestedQtyByProduct = new Map();
      const imeiIdsByProduct = {};
      for (const it of draftInv.items || []) {
        const prodId = String(it.productId?._id || it.productId);
        const trackImei = Boolean(it.productId?.trackImei);
        const qty = Number(it.quantity) || 1;
        const availStock = getProductRemainingStock(prodId, trackImei);
        const totalRequested = (requestedQtyByProduct.get(prodId) || 0) + qty;
        requestedQtyByProduct.set(prodId, totalRequested);
        if (totalRequested > availStock) {
          notify(
            availStock > 0
              ? `Only ${availStock} unit(s) remaining in stock for "${it.productId?.name || 'Product'}". Open draft in POS to adjust quantity.`
              : `"${it.productId?.name || 'Product'}" is out of stock.`,
            'error'
          );
          return;
        }
        if (trackImei) {
          const avail = (availableImeisByProduct.get(prodId) || []).slice(0, qty);
          if (avail.length < qty) {
            notify(`Not enough in-stock IMEIs for "${it.productId.name}". Open draft in POS to assign IMEIs.`, 'error');
            return;
          }
          imeiIdsByProduct[prodId] = avail.map((im) => im.id);
        }
      }
      const res = await api.sales.update(draftInv.id, {
        status: 'completed',
        paidAmount: 0,
        imeiIdsByProduct,
      });
      const confirmed = res?.data;
      if (confirmed?._id && confirmed.grandTotal > 0) {
        await api.payments.create({
          paymentType: 'receipt',
          partyType: 'Customer',
          partyId: confirmed.customerId,
          paymentNumber: `REC-${Date.now().toString(36).toUpperCase()}`,
          paymentDate: todayISO(),
          amount: confirmed.grandTotal,
          paymentMode: 'upi',
          reference: confirmed.invoiceNumber,
          notes: `Payment on confirming ${confirmed.invoiceNumber}`,
          status: 'completed',
          allocations: [
            {
              invoiceType: 'Sales',
              invoiceId: confirmed._id,
              allocatedAmount: confirmed.grandTotal,
            },
          ],
        });
      }
      notify(`Draft ${draftInv.invoiceNumber} confirmed.`, 'success');
      await loadSalesData();
      await openInvoicePreviewById(draftInv.id);
    } catch (err) {
      notify(extractApiError(err, 'Failed to confirm draft invoice.'), 'error');
    }
  };

  const handleCancelSale = (row) => {
    requestConfirm({
      title: `Cancel ${row.invoiceNumber}?`,
      message:
        row.status === 'completed'
          ? 'Cancelling this confirmed invoice restores sold IMEIs back to In Stock and reverses stock deductions. Blocked if returns, allocated payments, or active service jobs exist.'
          : 'This cancels the draft invoice.',
      confirmLabel: 'Cancel Invoice',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.sales.cancel(row.id);
          notify(`Invoice ${row.invoiceNumber} cancelled.`, 'success');
          await loadSalesData();
        } catch (err) {
          notify(extractApiError(err, 'Failed to cancel invoice.'), 'error');
        }
      },
    });
  };

  const handleQuickCustomer = async (e) => {
    e.preventDefault();
    if (!quickCust.name.trim() || !/^\d{10}$/.test(quickCust.phone.trim())) {
      notify('Enter a valid customer name and 10-digit phone number.', 'error');
      return;
    }
    const st = INDIAN_STATES.find((s) => s.code === quickCust.stateCode);
    setQuickCustSaving(true);
    try {
      const res = await api.customers.create({
        name: quickCust.name.trim(),
        phone: quickCust.phone.trim(),
        gstin: quickCust.gstin.trim().toUpperCase(),
        address: quickCust.city.trim(),
        state: st?.name || shopSettings.state,
        customerType: quickCust.gstin.trim() ? 'b2b' : 'retail',
        openingBalance: 0,
      });
      const created = res?.data;
      if (created?._id) {
        const normCreated = {
          ...created,
          id: String(created._id),
          customerType: created.customerType || 'retail',
          state: created.state || '',
        };
        setCustomers((prev) => [...prev, normCreated]);
        setCart((c) => ({
          ...c,
          customerId: normCreated.id,
          placeOfSupplyStateCode: getStateCodeByName(normCreated.state, shopSettings.stateCode),
        }));
        notify(`Customer "${normCreated.name}" added.`, 'success');
      }
      setQuickCustOpen(false);
      setQuickCust({ name: '', phone: '', gstin: '', city: '', stateCode: shopSettings.stateCode });
    } catch (err) {
      notify(extractApiError(err, 'Failed to create customer.'), 'error');
    } finally {
      setQuickCustSaving(false);
    }
  };

  const openReturnModal = async (row) => {
    setReturnError('');
    try {
      const res = await api.sales.getById(row.id);
      const inv = res?.data;
      if (!inv) return;
      setReturnInv(inv);
      setReturnForm({
        returnNumber: nextDocNumber('CN/26-27/', salesReturns, 'returnNumber'),
        date: todayISO(),
        reason: 'Customer return / Credit Note',
        selectedImeis: {},
        qtyMap: {},
        refundNow: true,
        refundAmount: '',
        refundAmountTouched: false,
        refundPaymentMode: 'upi',
        refundReference: '',
      });
    } catch (err) {
      notify(extractApiError(err, 'Failed to load invoice items for return.'), 'error');
    }
  };

  const returnLivePreview = useMemo(() => {
    if (!returnInv) {
      return { subtotal: 0, tax: 0, total: 0, maxRefundable: 0 };
    }
    let subtotal = 0;
    let tax = 0;
    for (const it of returnInv.items || []) {
      const salesItemId = String(it._id);
      const trackImei = Boolean(it.productId?.trackImei);
      const qty = trackImei
        ? (returnForm.selectedImeis[salesItemId] || []).filter(Boolean).length
        : Math.max(0, parseInt(returnForm.qtyMap[salesItemId], 10) || 0);
      if (qty <= 0) continue;
      const lineTaxable = round2(qty * (Number(it.unitPrice) || 0));
      const lineTax = round2((lineTaxable * (Number(it.gstRate) || 0)) / 100);
      subtotal = round2(subtotal + lineTaxable);
      tax = round2(tax + lineTax);
    }
    const total = round2(subtotal + tax);
    const alreadyReturned = Number(returnInv.returnedAmount) || 0;
    const netDueAfter = Math.max(0, round2((Number(returnInv.grandTotal) || 0) - alreadyReturned - total));
    const alreadyPaidNet = Math.max(0, Number(returnInv.paidAmount) || 0);
    const maxRefundable = round2(Math.min(total, Math.max(0, alreadyPaidNet - netDueAfter)));
    return { subtotal, tax, total, maxRefundable };
  }, [returnInv, returnForm.selectedImeis, returnForm.qtyMap]);

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!returnInv) return;
    setReturnError('');

    if (!String(returnForm.returnNumber || '').trim()) {
      setReturnError('Credit Note number is required.');
      return;
    }
    if (!String(returnForm.reason || '').trim()) {
      setReturnError('Return reason is required.');
      return;
    }

    const items = [];
    for (const it of returnInv.items || []) {
      const salesItemId = String(it._id);
      const trackImei = Boolean(it.productId?.trackImei);
      if (trackImei) {
        const chosen = (returnForm.selectedImeis[salesItemId] || []).filter(Boolean);
        if (chosen.length > 0) {
          items.push({
            salesItemId,
            quantity: chosen.length,
            imeiIds: chosen,
          });
        }
      } else {
        const q = parseInt(returnForm.qtyMap[salesItemId], 10) || 0;
        if (q > 0) {
          items.push({
            salesItemId,
            quantity: q,
          });
        }
      }
    }

    if (items.length === 0) {
      setReturnError('Select at least one sold IMEI or quantity to return.');
      return;
    }

    let refundAmount = 0;
    if (returnForm.refundNow && canCreatePayment && returnLivePreview.maxRefundable > 0) {
      refundAmount =
        !returnForm.refundAmountTouched && returnForm.refundAmount === ''
          ? returnLivePreview.maxRefundable
          : round2(Number(returnForm.refundAmount) || 0);
      if (refundAmount < 0) {
        setReturnError('Refund amount cannot be negative.');
        return;
      }
      if (refundAmount > returnLivePreview.maxRefundable) {
        setReturnError(
          `Refund amount cannot exceed maximum refundable balance (${formatINR(returnLivePreview.maxRefundable)}).`
        );
        return;
      }
    }

    const payload = {
      salesId: String(returnInv._id),
      returnNumber: String(returnForm.returnNumber).trim().toUpperCase(),
      returnDate: returnForm.date || todayISO(),
      reason: String(returnForm.reason).trim(),
      items,
    };

    if (refundAmount > 0) {
      payload.refundAmount = refundAmount;
      payload.refundPaymentMode = returnForm.refundPaymentMode || 'upi';
      if (String(returnForm.refundReference || '').trim()) {
        payload.refundReference = String(returnForm.refundReference).trim();
      }
    }

    setReturnSaving(true);
    try {
      await api.salesReturns.create(payload);
      notify(
        refundAmount > 0
          ? `Credit Note issued & ${formatINR(refundAmount)} refund paid to customer.`
          : 'Sales return (Credit Note) recorded.',
        'success'
      );
      setReturnInv(null);
      await loadSalesData();
      if (canReadDashboard) refreshDashboard();
    } catch (err) {
      setReturnError(extractApiError(err, 'Failed to record sales return.'));
    } finally {
      setReturnSaving(false);
    }
  };

  const refundableSummary = useMemo(() => {
    const openReturns = salesReturns.filter((sr) => sr.refundableAmount > 0);
    return {
      count: openReturns.length,
      total: round2(openReturns.reduce((s, sr) => s + sr.refundableAmount, 0)),
    };
  }, [salesReturns]);

  const openRefundModal = useCallback(
    async ({ creditNote = null, sale = null } = {}) => {
      setRefundError('');
      let generatedVoucher = `CREF-${Date.now().toString().slice(-6)}`;
      if (canReadPayments) {
        try {
          const existingPayments = await fetchAllPages(api.payments, { paymentType: 'payment' });
          const nextNum = nextDocNumber('CREF/26-27/', existingPayments, 'paymentNumber');
          const used = new Set(existingPayments.map((p) => String(p.paymentNumber || '').toUpperCase()));
          if (!used.has(nextNum.toUpperCase())) {
            generatedVoucher = nextNum;
          }
        } catch {
          // keep fallback voucher number
        }
      }

      const fallbackReturn =
        creditNote ||
        (sale ? salesReturns.find((sr) => sr.salesId === sale.id && sr.refundableAmount > 0) : null) ||
        salesReturns.find((sr) => sr.refundableAmount > 0) ||
        null;

      const resolvedCustomerId =
        fallbackReturn?.customerId || sale?.customerId || customers[0]?.id || '';
      const initialAmt =
        fallbackReturn && fallbackReturn.refundableAmount > 0
          ? String(round2(fallbackReturn.refundableAmount))
          : sale && sale.refundableAmount > 0
            ? String(round2(sale.refundableAmount))
            : '';

      setRefundForm({
        paymentNumber: generatedVoucher,
        customerId: resolvedCustomerId,
        salesReturnId: fallbackReturn?.id || '',
        date: todayISO(),
        amount: initialAmt,
        paymentMode: 'upi',
        reference: fallbackReturn?.returnNumber || sale?.invoiceNumber || '',
        notes: fallbackReturn?.returnNumber
          ? `Customer refund against ${fallbackReturn.returnNumber}`
          : '',
      });
      setRefundModalOpen(true);
    },
    [canReadPayments, salesReturns, customers]
  );

  const openRefundableReturnsForCustomer = useMemo(() => {
    if (!refundForm.customerId) return [];
    return salesReturns.filter(
      (sr) => sr.customerId === refundForm.customerId && sr.refundableAmount > 0
    );
  }, [salesReturns, refundForm.customerId]);

  const selectedRefundReturn = useMemo(
    () => openRefundableReturnsForCustomer.find((sr) => sr.id === refundForm.salesReturnId) || null,
    [openRefundableReturnsForCustomer, refundForm.salesReturnId]
  );

  const handleRefundCustomerSubmit = async (e) => {
    e.preventDefault();
    setRefundError('');

    const voucher = String(refundForm.paymentNumber || '').trim().toUpperCase();
    const amount = round2(Number(refundForm.amount) || 0);

    if (!refundForm.customerId) {
      setRefundError('Select a customer.');
      return;
    }
    if (!voucher) {
      setRefundError('Voucher / Payment number is required.');
      return;
    }
    if (amount <= 0) {
      setRefundError('Enter a refund amount greater than zero.');
      return;
    }
    if (selectedRefundReturn && amount > round2(selectedRefundReturn.refundableAmount)) {
      setRefundError(
        `Refund amount cannot exceed remaining Credit Note refundable balance (${formatINR(selectedRefundReturn.refundableAmount)}).`
      );
      return;
    }

    const allocations = [];
    if (selectedRefundReturn) {
      const allocAmount = round2(Math.min(amount, selectedRefundReturn.refundableAmount));
      if (allocAmount > 0) {
        allocations.push({
          invoiceType: 'SalesReturn',
          invoiceId: selectedRefundReturn.id,
          allocatedAmount: allocAmount,
        });
      }
    }

    setRefundSaving(true);
    try {
      await api.payments.create({
        paymentType: 'payment',
        partyType: 'Customer',
        partyId: refundForm.customerId,
        paymentNumber: voucher,
        paymentDate: refundForm.date || todayISO(),
        amount,
        paymentMode: refundForm.paymentMode || 'upi',
        reference: String(refundForm.reference || '').trim(),
        notes: String(refundForm.notes || '').trim(),
        status: 'completed',
        allocations,
      });
      notify(
        selectedRefundReturn
          ? `Recorded ${formatINR(amount)} customer refund for ${selectedRefundReturn.returnNumber}.`
          : `Recorded ${formatINR(amount)} customer refund.`,
        'success'
      );
      setRefundModalOpen(false);
      await loadSalesData();
      if (canReadDashboard) refreshDashboard();
    } catch (err) {
      setRefundError(extractApiError(err, 'Failed to record customer refund.'));
    } finally {
      setRefundSaving(false);
    }
  };

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canReadSales) {
      list.push({ key: 'invoices', label: 'GST Invoices', count: sales.length });
    }
    if (canCreateSales || (cart.id && canEditSales)) {
      list.push({
        key: 'pos',
        label: cart.id ? `Edit Draft (${cart.invoiceNumber})` : 'POS Billing / New Invoice',
      });
    }
    if (canReadReturns) {
      list.push({ key: 'returns', label: 'Sales Returns (Credit Notes)', count: salesReturns.length });
    }
    return list;
  }, [canReadSales, canCreateSales, canEditSales, canReadReturns, sales.length, salesReturns.length, cart.id, cart.invoiceNumber]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === tab)) {
      setTab(visibleTabs[0].key);
    }
  }, [visibleTabs, tab]);

  return (
    <div>
      <PageHeader
        title="Sales & Billing"
        subtitle="POS counter billing, GST tax invoicing (CGST/SGST/IGST), A4 print/PDF, and credit notes"
        tabs={visibleTabs}
        activeTab={tab}
        onTabChange={(nextTab) => {
          if (nextTab === 'pos' && !cart.id && !cart.invoiceNumber && cart.items.length === 0) {
            startNewPOS();
          } else {
            setTab(nextTab);
          }
        }}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSalesData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-[13px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {tab !== 'pos' && canCreatePayment && refundableSummary.total > 0 && (
              <button
                type="button"
                onClick={() => openRefundModal()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-[13px] font-semibold text-amber-800 bg-amber-50/80 border border-amber-200 hover:bg-amber-100/70 rounded-lg shadow-2xs cursor-pointer transition-all"
              >
                <ArrowUpRight className="w-4 h-4 text-amber-700" />
                <span>Pay Refund</span>
                {refundableSummary.count > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold bg-amber-600 text-white tabular-nums">
                    {refundableSummary.count}
                  </span>
                )}
              </button>
            )}
            {tab !== 'pos' && canCreateSales && (
              <button
                type="button"
                onClick={() => startNewPOS()}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                New POS Invoice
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
            onClick={loadSalesData}
            className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* INVOICES LIST */}
      {canReadSales && tab === 'invoices' && (
        <DataTable
          data={sales}
          loading={loading}
          searchPlaceholder="Search invoice number, customer, phone..."
          searchKeys={['invoiceNumber', 'customerName', 'customerPhone']}
          emptyTitle={loading ? 'Loading invoices...' : 'No GST invoices yet'}
          emptyDescription={
            loading
              ? 'Fetching customer GST invoices from MongoDB.'
              : 'Click "+ New POS Invoice" to create your first bill.'
          }
          filters={[
            {
              key: 'status',
              label: 'Doc Status',
              options: [
                { value: 'completed', label: 'Confirmed' },
                { value: 'partially_returned', label: 'Partial Return' },
                { value: 'returned', label: 'Returned' },
                { value: 'draft', label: 'Draft' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
            {
              key: 'payLabel',
              label: 'Payment',
              options: [
                { value: 'Paid', label: 'Paid' },
                { value: 'Partial', label: 'Partial' },
                { value: 'Unpaid', label: 'Unpaid' },
                { value: 'Draft', label: 'Draft' },
                { value: 'Returned', label: 'Returned' },
                { value: 'Cancelled', label: 'Cancelled' },
              ],
            },
          ]}
          onRowClick={(r) => openInvoicePreviewById(r.id)}
          columns={[
            {
              key: 'invoiceNumber',
              label: 'Invoice No.',
              render: (r) => {
                const isInterState =
                  r.customerState &&
                  r.customerState.trim().toLowerCase() !== shopSettings.state.trim().toLowerCase();
                return (
                  <div>
                    <div className="font-mono text-[12.5px] font-semibold text-[#2563EB]">{r.invoiceNumber}</div>
                    <div className="text-[11px] text-slate-500">
                      {isInterState ? 'IGST' : 'CGST + SGST'}
                      {r.paymentMode ? ` · ${PAYMENT_MODE_LABELS[r.paymentMode] || r.paymentMode}` : ''}
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'customerName',
              label: 'Customer',
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.customerName}</div>
                  <div className="text-[11px] font-mono text-slate-500">{r.customerPhone || '-'}</div>
                </div>
              ),
            },
            { key: 'date', label: 'Date', cellClassName: 'md:whitespace-nowrap', render: (r) => formatDate(r.invoiceDate) },
            {
              key: 'grandTotal',
              label: 'Total',
              align: 'right',
              render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.grandTotal)}</span>,
            },
            {
              key: 'paidAmount',
              label: 'Paid',
              align: 'right',
              render: (r) => <span className="text-emerald-700">{r.paidAmount > 0 ? formatINR(r.paidAmount) : '—'}</span>,
            },
            {
              key: 'netBalanceAmount',
              label: 'Balance',
              align: 'right',
              render: (r) =>
                r.netBalanceAmount > 0 ? (
                  <span className="font-semibold text-red-700">{formatINR(r.netBalanceAmount)}</span>
                ) : r.refundableAmount > 0 ? (
                  <span className="font-semibold text-emerald-700">{formatINR(r.refundableAmount)} CR</span>
                ) : (
                  '—'
                ),
            },
            { key: 'status', label: 'Status', render: (r) => <StatusText status={r.payLabel} /> },
            {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  {r.refundableAmount > 0 && canCreatePayment && (
                    <button
                      type="button"
                      onClick={() => openRefundModal({ sale: r })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-md cursor-pointer transition-colors"
                      title="Issue refund to customer"
                    >
                      <ArrowUpRight className="w-3 h-3" />
                      <span>Refund</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openInvoicePreviewById(r.id)}
                    className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer transition-colors"
                    title="Preview / Print A4"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(r)}
                    className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer transition-colors"
                    title="Download PDF"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  {r.status === 'draft' && canEditSales && (
                    <button
                      type="button"
                      onClick={() => loadDraftIntoPOS(r)}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer transition-colors"
                      title="Edit draft"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  {['completed', 'partially_returned'].includes(r.status) && canCreateReturn && (
                    <button
                      type="button"
                      onClick={() => openReturnModal(r)}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer transition-colors"
                      title="Sales Return / Credit Note"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                  {['draft', 'completed'].includes(r.status) && canEditSales && (
                    <button
                      type="button"
                      onClick={() => handleCancelSale(r)}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                      title="Cancel invoice"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* POS BILLING WORKSPACE */}
      {(canCreateSales || (cart.id && canEditSales)) && tab === 'pos' && (
        <div className="space-y-4">
          {cart.items.length > 0 && (
            <div className="xl:hidden sticky top-2 z-20 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/95 backdrop-blur px-3.5 py-2.5 shadow-sm">
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-blue-900">
                  {cart.items.length} item{cart.items.length === 1 ? '' : 's'} in bill
                </div>
                <div className="text-[15px] font-bold text-[#2563EB] tabular-nums">
                  {formatINR(cartTotals.grandTotal, true)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => document.getElementById('pos-cart-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[38px] text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer"
              >
                Review &amp; Pay ↓
              </button>
            </div>
          )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Product Catalog */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  placeholder="Search model, SKU, or scan 15-digit IMEI..."
                  className="w-full h-10 pl-9.5 pr-3 text-[13.5px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#2563EB] transition-colors"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setPosCategory('all')}
                  className={`px-3 py-1.5 text-[12.5px] font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                    posCategory === 'all' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setPosCategory(cat.id)}
                    className={`px-3 py-1.5 text-[12.5px] font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                      posCategory === cat.id ? 'bg-[#2563EB] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[400px] xl:max-h-[580px] overflow-y-auto erp-scrollbar divide-y divide-slate-100">
              {posCatalog.length === 0 ? (
                <div className="py-12 px-4 text-center text-[13px] text-slate-500">
                  {loading
                    ? 'Loading product catalog...'
                    : 'No matching active products found. Add products in Master Data.'}
                </div>
              ) : (
                posCatalog.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    disabled={prod.liveStock <= 0}
                    onClick={() => addProductToCart(prod)}
                    className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-blue-50/40 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-slate-900 truncate">{prod.name}</div>
                      <div className="text-[11.5px] text-slate-500 truncate">
                        {prod.variant || 'Standard'} · HSN {prod.hsn} · GST {prod.gstRate}%
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[13.5px] font-semibold text-slate-900 tabular-nums">{formatINR(prod.sellingPrice)}</div>
                      <div className={`text-[11.5px] tabular-nums ${prod.liveStock <= prod.reorderLevel ? 'text-amber-700 font-medium' : 'text-emerald-700'}`}>
                        {prod.liveStock > 0 ? `${prod.liveStock} in stock` : 'Out of stock'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Right: Invoice Builder */}
          <div id="pos-cart-section" className="xl:col-span-7 bg-white border border-slate-200 rounded-xl shadow-[var(--erp-shadow-xs)] p-4 sm:p-5 space-y-4 scroll-mt-20">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7">
                <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Customer *</label>
                <div className="flex gap-1.5">
                  <Select
                    value={cart.customerId}
                    onChange={(e) => {
                      const c = customers.find((x) => x.id === e.target.value);
                      setCart({
                        ...cart,
                        customerId: e.target.value,
                        placeOfSupplyStateCode: getStateCodeByName(c?.state, shopSettings.stateCode),
                      });
                    }}
                    className="flex-1 min-w-0 h-10 px-2.5 text-[13.5px] border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({CUSTOMER_TYPE_LABELS[c.customerType] || c.customerType})
                      </option>
                    ))}
                  </Select>
                  {canCreateCustomer && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCust({
                          name: '',
                          phone: '',
                          gstin: '',
                          city: '',
                          stateCode: shopSettings.stateCode || '24',
                        });
                        setQuickCustOpen(true);
                      }}
                      className="inline-flex items-center justify-center w-10 h-10 shrink-0 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
                      title="Quick add customer"
                    >
                      <UserPlus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Place of Supply</label>
                <Select
                  value={cart.placeOfSupplyStateCode}
                  onChange={(e) => setCart({ ...cart, placeOfSupplyStateCode: e.target.value })}
                  className="w-full h-10 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Invoice No.</label>
                <input
                  type="text"
                  value={cart.invoiceNumber}
                  onChange={(e) => setCart({ ...cart, invoiceNumber: e.target.value.toUpperCase() })}
                  placeholder={`${shopSettings.invoicePrefix || 'ST/26-27/'}001`}
                  className="w-full h-10 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[12.5px] font-medium text-slate-700 mb-1">Invoice Date</label>
                <input
                  type="date"
                  value={cart.date}
                  onChange={(e) => setCart({ ...cart, date: e.target.value })}
                  className="w-full h-10 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Tax regime notice */}
            <div className="text-[12px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <span>
                Tax Regime:{' '}
                <strong className="text-slate-900">
                  {cartTotals.isInterState ? 'Inter-State Supply (IGST)' : 'Intra-State Supply (CGST + SGST)'}
                </strong>
              </span>
              <span className="font-mono text-[11.5px] text-slate-500">
                Shop State: {shopSettings.stateCode} → Supply: {cart.placeOfSupplyStateCode}
              </span>
            </div>

            {/* Cart Items */}
            {cart.items.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg py-10 text-center text-[13px] text-slate-500">
                Click any product from the left panel to add it to this bill.
              </div>
            ) : (
              <div className="space-y-3">
                {cart.items.map((item, idx) => {
                  const availImeis = availableImeisByProduct.get(item.productId) || [];
                  const maxLineStock = getLineMaxStock(cart.items, idx);
                  const lineCalc = cartTotals.items[idx];
                  return (
                    <div key={`${item.productId}_${idx}`} className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50/40">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-slate-900 truncate">{item.productName}</div>
                          <div className="text-[12px] text-slate-500">
                            {item.variant || 'Standard'} · HSN {item.hsnCode || '8517'} · GST {item.gstRate}%
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[14px] font-semibold text-slate-900 tabular-nums">
                            {formatINR(lineCalc?.total || 0)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCart((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="block text-[11px] font-medium text-slate-600">Qty</label>
                            <span
                              className={`text-[10.5px] font-medium tabular-nums ${
                                maxLineStock <= 0 ? 'text-red-600' : 'text-slate-400'
                              }`}
                            >
                              {maxLineStock > 0 ? `Max ${maxLineStock}` : 'Out of stock'}
                            </span>
                          </div>
                          <input
                            type="number"
                            min="1"
                            max={maxLineStock > 0 ? maxLineStock : 1}
                            step="1"
                            value={item.qty}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                updateCartLine(idx, { qty: '' });
                                return;
                              }
                              updateCartLine(idx, { qty: raw });
                            }}
                            onBlur={() => {
                              if (item.qty === '' || (parseInt(item.qty, 10) || 0) < 1) {
                                updateCartLine(idx, { qty: 1 });
                              }
                            }}
                            className="w-full h-9.5 px-2.5 text-[13px] bg-white border border-slate-300 rounded-lg tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">Rate (₹)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) => updateCartLine(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full h-9.5 px-2.5 text-[13px] bg-white border border-slate-300 rounded-lg tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">Disc (₹)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.discount}
                            disabled={!(cart.id ? canEditSales : canCreateSales)}
                            onChange={(e) => updateCartLine(idx, { discount: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full h-9.5 px-2.5 text-[13px] bg-white border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100"
                          />
                        </div>
                      </div>

                      {item.trackImei && (
                        <div className="pt-2.5 border-t border-slate-200/70">
                          <div className="text-[11.5px] font-medium text-slate-600 mb-1.5">
                            Select {item.qty} in-stock IMEI serial(s):
                          </div>
                          <div
                            className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                              (item.imeiIds || []).length > 6 ? 'max-h-[180px] overflow-y-auto erp-scrollbar pr-0.5' : ''
                            }`}
                          >
                            {(item.imeiIds || []).map((val, k) => (
                              <Select
                                key={k}
                                value={val}
                                onChange={(e) => {
                                  const next = [...item.imeiIds];
                                  next[k] = e.target.value;
                                  updateCartLine(idx, { imeiIds: next });
                                }}
                                className="w-full h-9.5 px-2.5 text-[12.5px] font-mono border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="">-- Choose IMEI #{k + 1} --</option>
                                {availImeis.map((im) => (
                                  <option key={im.id} value={im.id}>
                                    {im.imeiNumber}
                                  </option>
                                ))}
                              </Select>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Payment & Totals */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-200">
              <div className="lg:col-span-6 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-medium text-slate-700 mb-1">Payment Mode</label>
                    <Select
                      value={cart.paymentMode}
                      onChange={(e) => setCart({ ...cart, paymentMode: e.target.value })}
                      className="w-full h-9.5 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-slate-700 mb-1">Extra Disc (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cart.extraDiscount}
                      disabled={!(cart.id ? canEditSales : canCreateSales)}
                      onChange={(e) => setCart({ ...cart, extraDiscount: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full h-9.5 px-2.5 text-[13px] border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50"
                    />
                  </div>
                </div>
                {canCreatePayment && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[11.5px] font-medium text-slate-700">Amount Collected (₹)</label>
                      <span className="text-[11px] text-slate-400">Blank = full payment</span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cart.initialPaid}
                      onChange={(e) => setCart({ ...cart, initialPaid: e.target.value })}
                      placeholder={`Full: ${formatINR(cartTotals.grandTotal)}`}
                      className="w-full h-9.5 px-2.5 text-[13px] border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11.5px] font-medium text-slate-700 mb-1">Notes</label>
                  <input
                    type="text"
                    value={cart.notes}
                    onChange={(e) => setCart({ ...cart, notes: e.target.value })}
                    placeholder="Optional invoice notes..."
                    className="w-full h-9.5 px-2.5 text-[13px] border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-[13px] space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Sub Total</span>
                  <span>{formatINR(cartTotals.subTotal, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Discount</span>
                  <span className="text-emerald-700">- {formatINR(cartTotals.discountTotal, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Taxable Value</span>
                  <span>{formatINR(cartTotals.taxableTotal, true)}</span>
                </div>
                {cartTotals.isInterState ? (
                  <div className="flex justify-between">
                    <span className="text-slate-500">IGST</span>
                    <span>{formatINR(cartTotals.igstTotal, true)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-500">CGST</span>
                      <span>{formatINR(cartTotals.cgstTotal, true)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">SGST</span>
                      <span>{formatINR(cartTotals.sgstTotal, true)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between pt-2.5 border-t border-slate-200 text-[17px] font-bold text-[#2563EB]">
                  <span>Grand Total</span>
                  <span>{formatINR(cartTotals.grandTotal, true)}</span>
                </div>
              </div>
            </div>

            {/* POS Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={previewCurrentCart}
                disabled={!cart.items.length || savingCart}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Eye className="w-4 h-4" />
                Preview Invoice
              </button>
              {(cart.id ? canEditSales : canCreateSales) && (
                <button
                  type="button"
                  onClick={() => submitCart('draft')}
                  disabled={!cart.items.length || savingCart}
                  className="inline-flex items-center justify-center px-4 min-h-[42px] text-[13.5px] font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer transition-colors"
                >
                  Save as Draft
                </button>
              )}
              {(cart.id ? canEditSales : canCreateSales) && (
                <button
                  type="button"
                  onClick={() => submitCart('completed')}
                  disabled={!cart.items.length || savingCart}
                  className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[42px] w-full sm:w-auto text-[13.5px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingCart ? 'Generating...' : 'Confirm & Generate Invoice'}
                </button>
              )}
            </div>
          </div>
        </div>
        </div>
      )}

      {/* SALES RETURNS / CREDIT NOTES */}
      {canReadReturns && tab === 'returns' && (
        <DataTable
          data={salesReturns}
          loading={loading}
          searchPlaceholder="Search credit note, invoice, customer..."
          searchKeys={['returnNumber', 'invoiceNumber', 'customerName', 'reason']}
          emptyTitle={loading ? 'Loading credit notes...' : 'No sales returns recorded'}
          emptyDescription={
            loading
              ? 'Fetching sales returns from MongoDB.'
              : 'Issue a Credit Note from any confirmed invoice to return stock and adjust the customer balance.'
          }
          columns={[
            { key: 'returnNumber', label: 'Credit Note', cellClassName: 'font-mono text-[12.5px] font-medium text-slate-900' },
            { key: 'invoiceNumber', label: 'Original Invoice', cellClassName: 'font-mono text-[12.5px] text-[#2563EB]' },
            { key: 'customerName', label: 'Customer' },
            { key: 'date', label: 'Date', cellClassName: 'md:whitespace-nowrap', render: (r) => formatDate(r.returnDate) },
            { key: 'reason', label: 'Reason' },
            { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
            {
              key: 'grandTotal',
              label: 'Credit Value',
              align: 'right',
              render: (r) => <span className="font-medium text-slate-900">{formatINR(r.grandTotal)}</span>,
            },
            {
              key: 'refundedAmount',
              label: 'Refunded',
              align: 'right',
              render: (r) =>
                r.refundedAmount > 0 ? (
                  <span className="font-medium text-emerald-700">{formatINR(r.refundedAmount)}</span>
                ) : r.refundableAmount > 0 ? (
                  <span className="text-[12px] font-semibold text-amber-700">Due {formatINR(r.refundableAmount)}</span>
                ) : (
                  <span className="text-slate-400">Adjusted in Bill</span>
                ),
            },
            canCreatePayment && {
              key: 'actions',
              label: 'Actions',
              sortable: false,
              align: 'right',
              render: (r) =>
                r.refundableAmount > 0 ? (
                  <button
                    type="button"
                    onClick={() => openRefundModal({ creditNote: r })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-md cursor-pointer transition-colors"
                    title="Pay customer refund for this Credit Note"
                  >
                    <ArrowUpRight className="w-3 h-3" />
                    <span>Pay Refund</span>
                  </button>
                ) : (
                  <span className="text-slate-400">—</span>
                ),
            },
          ].filter(Boolean)}
        />
      )}

      {/* Quick Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => {
          if (!quickCustSaving) setQuickCustOpen(false);
        }}
        title="Quick Add Customer"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuickCustOpen(false)}
              disabled={quickCustSaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="qc-form"
              disabled={quickCustSaving}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {quickCustSaving ? 'Adding...' : 'Add Customer'}
            </button>
          </>
        }
      >
        <form id="qc-form" onSubmit={handleQuickCustomer} className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Full Name / Firm *</label>
            <input
              type="text"
              required
              value={quickCust.name}
              onChange={(e) => setQuickCust({ ...quickCust, name: e.target.value })}
              className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">Phone (10-digit) *</label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={10}
              value={quickCust.phone}
              onChange={(e) => setQuickCust({ ...quickCust, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              placeholder="10-digit phone number"
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Address / City</label>
              <input
                type="text"
                value={quickCust.city}
                onChange={(e) => setQuickCust({ ...quickCust, city: e.target.value })}
                className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">State</label>
              <Select
                value={quickCust.stateCode}
                onChange={(e) => setQuickCust({ ...quickCust, stateCode: e.target.value })}
                className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>{s.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">GSTIN (optional)</label>
            <input
              type="text"
              value={quickCust.gstin}
              onChange={(e) => setQuickCust({ ...quickCust, gstin: e.target.value.toUpperCase() })}
              className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>

      {/* Sales Return Modal */}
      <Modal
        open={Boolean(returnInv)}
        onClose={() => {
          if (!returnSaving) setReturnInv(null);
        }}
        title={`Sales Return (Credit Note) · ${returnInv?.invoiceNumber || ''}`}
        subtitle="Returned items and sold IMEIs are restored to In Stock inventory."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReturnInv(null)}
              disabled={returnSaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="sr-form"
              disabled={returnSaving}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {returnSaving ? 'Issuing...' : 'Issue Credit Note'}
            </button>
          </>
        }
      >
        {returnInv && (
          <form id="sr-form" onSubmit={handleReturnSubmit} className="space-y-4">
            {returnError && (
              <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {returnError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Credit Note No. *</label>
                <input
                  type="text"
                  value={returnForm.returnNumber}
                  onChange={(e) => setReturnForm({ ...returnForm, returnNumber: e.target.value.toUpperCase() })}
                  className="w-full h-9 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Return Date</label>
                <input
                  type="date"
                  value={returnForm.date}
                  onChange={(e) => setReturnForm({ ...returnForm, date: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Reason *</label>
                <input
                  type="text"
                  value={returnForm.reason}
                  onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })}
                  className="w-full h-9 px-3 text-[13px] border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {(returnInv.items || []).map((it) => {
                const salesItemId = String(it._id);
                const trackImei = Boolean(it.productId?.trackImei);
                const soldImeis = (it.imeis || []).filter((im) => im && im.status === 'sold');

                if (trackImei) {
                  return (
                    <div key={salesItemId} className="border border-slate-200 rounded-lg p-3">
                      <div className="text-[13px] font-medium text-slate-900">
                        {it.productId?.name || 'Product'} {it.productId?.variant ? `(${it.productId.variant})` : ''}
                      </div>
                      {soldImeis.length === 0 ? (
                        <div className="text-[12px] text-slate-500 mt-1">All sold IMEIs already returned or unavailable.</div>
                      ) : (
                        <div className="mt-1.5 space-y-1">
                          {soldImeis.map((im) => {
                            const imeiId = String(im._id);
                            const checked = (returnForm.selectedImeis[salesItemId] || []).includes(imeiId);
                            return (
                              <label key={imeiId} className="flex items-center gap-2 text-[12px] font-mono cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const cur = returnForm.selectedImeis[salesItemId] || [];
                                    const next = e.target.checked ? [...cur, imeiId] : cur.filter((x) => x !== imeiId);
                                    setReturnForm({
                                      ...returnForm,
                                      selectedImeis: { ...returnForm.selectedImeis, [salesItemId]: next },
                                    });
                                  }}
                                />
                                {im.imeiNumber}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={salesItemId} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium text-slate-900">
                        {it.productId?.name || 'Product'} {it.productId?.variant ? `(${it.productId.variant})` : ''}
                      </div>
                      <div className="text-[11.5px] text-slate-500">
                        Billed: {it.quantity} · Returnable: {it.remainingQuantity ?? it.quantity}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.remainingQuantity ?? it.quantity}
                      disabled={(it.remainingQuantity ?? it.quantity) <= 0}
                      value={returnForm.qtyMap[salesItemId] || ''}
                      onChange={(e) =>
                        setReturnForm({
                          ...returnForm,
                          qtyMap: { ...returnForm.qtyMap, [salesItemId]: e.target.value },
                        })
                      }
                      placeholder="Qty"
                      className="w-20 h-8 px-2 text-[13px] border border-slate-300 rounded tabular-nums"
                    />
                  </div>
                );
              })}
            </div>

            {returnLivePreview.total > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between text-[13px] tabular-nums">
                <span className="text-slate-600 font-medium">Credit Note Value (Incl. GST)</span>
                <span className="font-semibold text-slate-900">{formatINR(returnLivePreview.total)}</span>
              </div>
            )}

            {returnLivePreview.maxRefundable > 0 && canCreatePayment && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 space-y-3">
                <label className="flex items-center gap-2 text-[13px] font-semibold text-emerald-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(returnForm.refundNow)}
                    onChange={(e) => setReturnForm({ ...returnForm, refundNow: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    Issue refund to customer now (Max: {formatINR(returnLivePreview.maxRefundable)})
                  </span>
                </label>

                {returnForm.refundNow ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11.5px] font-medium text-slate-700 mb-1">
                          Refund Amount (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={returnLivePreview.maxRefundable}
                          step="0.01"
                          value={
                            !returnForm.refundAmountTouched && returnForm.refundAmount === ''
                              ? String(returnLivePreview.maxRefundable)
                              : returnForm.refundAmount
                          }
                          onChange={(e) =>
                            setReturnForm({
                              ...returnForm,
                              refundAmount: e.target.value,
                              refundAmountTouched: true,
                            })
                          }
                          className="w-full h-9 px-3 text-[13px] font-semibold bg-white border border-slate-300 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-slate-700 mb-1">
                          Refund Mode
                        </label>
                        <Select
                          value={returnForm.refundPaymentMode}
                          onChange={(e) => setReturnForm({ ...returnForm, refundPaymentMode: e.target.value })}
                          className="w-full h-9 px-2.5 text-[13px] border border-slate-300 rounded-lg bg-white"
                        >
                          {PAYMENT_MODES.map((m) => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                          ))}
                        </Select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-medium text-slate-700 mb-1">
                        Refund Reference / UTR (Optional)
                      </label>
                      <input
                        type="text"
                        value={returnForm.refundReference}
                        onChange={(e) => setReturnForm({ ...returnForm, refundReference: e.target.value })}
                        placeholder="UPI ref / Cash voucher"
                        className="w-full h-8.5 px-3 text-[12.5px] font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-[12px] text-amber-800">
                    Unpaid refund will stay tracked as Refund Due on this Credit Note and Customer Account until paid via &quot;Pay Refund&quot;.
                  </p>
                )}
              </div>
            )}
          </form>
        )}
      </Modal>

      {/* Pay Customer Refund Modal */}
      <Modal
        open={refundModalOpen}
        onClose={() => {
          if (!refundSaving) setRefundModalOpen(false);
        }}
        title="Pay Customer Refund"
        subtitle="Record money paid back to a customer against an overpaid Sales Return (Credit Note)."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRefundModalOpen(false)}
              disabled={refundSaving}
              className="px-4 py-2 text-[13px] border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="sales-refund-form"
              disabled={refundSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13.5px] font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
            >
              <ArrowUpRight className="w-4 h-4" />
              {refundSaving ? 'Saving...' : 'Pay Refund'}
            </button>
          </>
        }
      >
        <form id="sales-refund-form" onSubmit={handleRefundCustomerSubmit} className="space-y-3.5">
          {refundError && (
            <div className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {refundError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Refund Voucher No. *</label>
              <input
                type="text"
                required
                value={refundForm.paymentNumber}
                onChange={(e) => setRefundForm({ ...refundForm, paymentNumber: e.target.value.toUpperCase() })}
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Refund Date *</label>
              <input
                type="date"
                required
                value={refundForm.date}
                onChange={(e) => setRefundForm({ ...refundForm, date: e.target.value })}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Customer *</label>
              <Select
                value={refundForm.customerId}
                onChange={(e) => {
                  const nextCustomerId = e.target.value;
                  const matchingReturn = salesReturns.find(
                    (sr) => sr.customerId === nextCustomerId && sr.refundableAmount > 0
                  );
                  setRefundForm((prev) => ({
                    ...prev,
                    customerId: nextCustomerId,
                    salesReturnId: matchingReturn ? matchingReturn.id : '',
                    amount: matchingReturn ? String(round2(matchingReturn.refundableAmount)) : '',
                    reference: matchingReturn ? matchingReturn.returnNumber : '',
                    notes: matchingReturn ? `Customer refund against ${matchingReturn.returnNumber}` : '',
                  }));
                }}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Select Customer --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Link to Credit Note</label>
              <Select
                value={refundForm.salesReturnId}
                onChange={(e) => {
                  const chosenId = e.target.value;
                  const chosen = openRefundableReturnsForCustomer.find((r) => r.id === chosenId) || null;
                  setRefundForm((prev) => ({
                    ...prev,
                    salesReturnId: chosenId,
                    amount: chosen ? String(round2(chosen.refundableAmount)) : prev.amount,
                    reference: chosen ? chosen.returnNumber : prev.reference,
                    notes: chosen ? `Customer refund against ${chosen.returnNumber}` : prev.notes,
                  }));
                }}
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">On Account (General Refund)</option>
                {openRefundableReturnsForCustomer.map((sr) => (
                  <option key={sr.id} value={sr.id}>
                    {sr.returnNumber} ({sr.invoiceNumber}) — Refundable {formatINR(sr.refundableAmount)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {selectedRefundReturn && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 grid grid-cols-3 gap-2 text-[12px] tabular-nums">
              <div>
                <div className="text-slate-500">Credit Value</div>
                <div className="font-semibold text-slate-900">{formatINR(selectedRefundReturn.grandTotal)}</div>
              </div>
              <div>
                <div className="text-slate-500">Already Refunded</div>
                <div className="font-semibold text-slate-700">{formatINR(selectedRefundReturn.refundedAmount)}</div>
              </div>
              <div>
                <div className="text-slate-500">Refundable Balance</div>
                <div className="font-semibold text-amber-800">{formatINR(selectedRefundReturn.refundableAmount)}</div>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-[12px] font-medium text-slate-700">Refund Amount (₹) *</label>
              {selectedRefundReturn && selectedRefundReturn.refundableAmount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setRefundForm((prev) => ({ ...prev, amount: String(round2(selectedRefundReturn.refundableAmount)) }))
                  }
                  className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer transition-colors"
                >
                  Full Refund
                </button>
              )}
            </div>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              max={selectedRefundReturn ? round2(selectedRefundReturn.refundableAmount) : undefined}
              value={refundForm.amount}
              onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
              placeholder="0.00"
              className="w-full h-10 px-3 text-[14px] font-semibold border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-100 focus:border-amber-600"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1.5">Payment Mode *</label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {PAYMENT_MODES.map((m) => {
                const active = refundForm.paymentMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setRefundForm({ ...refundForm, paymentMode: m.value })}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Reference / UTR / Note No.</label>
              <input
                type="text"
                value={refundForm.reference}
                onChange={(e) => setRefundForm({ ...refundForm, reference: e.target.value })}
                placeholder="Credit Note / UTR"
                className="w-full h-9.5 px-3 text-[13px] font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={refundForm.notes}
                onChange={(e) => setRefundForm({ ...refundForm, notes: e.target.value })}
                placeholder="Customer refund note"
                className="w-full h-9.5 px-3 text-[13px] border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* A4 Invoice Preview Modal */}
      <InvoicePreviewModal
        open={Boolean(previewData)}
        onClose={() => setPreviewData(null)}
        invoice={previewData?.invoice}
        customer={previewData?.customer}
        settings={shopSettings}
        totals={previewData?.totals}
        paidAmount={previewData?.paidAmount || 0}
        balanceAmount={previewData?.balanceAmount || 0}
        onEditDraft={
          previewData?.invoice?.status === 'draft' &&
          (previewData.isUnsaved ? canCreateSales || canEditSales : canEditSales)
            ? () => {
                if (previewData.isUnsaved) {
                  setPreviewData(null);
                  setTab('pos');
                } else {
                  loadDraftIntoPOS(previewData.invoice);
                }
              }
            : null
        }
        onConfirmDraft={
          previewData?.invoice?.status === 'draft' &&
          (previewData.isUnsaved ? canCreateSales : canEditSales)
            ? () => {
                if (previewData.isUnsaved) {
                  submitCart('completed');
                } else {
                  handleConfirmSavedDraftFromPreview(previewData.invoice);
                }
              }
            : null
        }
      />
    </div>
  );
}
