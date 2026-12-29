import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { storageService } from '../services/storageService';
import { generateId, todayISO, round2 } from '../utils/format';
import { isValidIMEI } from '../utils/gst';
import { getInvoiceTotals, getPurchaseTotals } from '../services/erpCalculations';

const ERPContext = createContext(null);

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

export function ERPProvider({ children }) {
  const [state, setState] = useState(() => storageService.loadState());
  const [currentUser, setCurrentUser] = useState(() => {
    const loaded = storageService.loadState();
    const session = storageService.loadSession();
    if (session?.userId) {
      const found = loaded.staff.find((u) => u.id === session.userId && u.active);
      if (found) return found;
    }
    // Default auto-login as Owner so the ERP is immediately usable on first load
    return loaded.staff[0] || null;
  });
  const [activeModule, setActiveModule] = useState('dashboard');
  const [moduleSubIntent, setModuleSubIntent] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  useEffect(() => {
    storageService.saveState(state);
  }, [state]);

  useEffect(() => {
    storageService.saveSession(currentUser);
  }, [currentUser]);

  const notify = useCallback((message, type = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const requestConfirm = useCallback(({ title, message, confirmLabel = 'Confirm', variant = 'danger', onConfirm }) => {
    setConfirmState({ title, message, confirmLabel, variant, onConfirm });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState(null);
  }, []);

  const navigate = useCallback((moduleKey, intent = null) => {
    setActiveModule(moduleKey);
    setModuleSubIntent(intent);
  }, []);

  const clearIntent = useCallback(() => {
    setModuleSubIntent(null);
  }, []);

  // RBAC helper
  const can = useCallback(
    (moduleKey, action = 'view') => {
      if (!currentUser) return false;
      if (currentUser.role === 'Owner') return true;
      const perms = state.rolePermissions?.[currentUser.role]?.[moduleKey] || [];
      return perms.includes(action);
    },
    [currentUser, state.rolePermissions]
  );

  // Auth actions
  const login = useCallback(
    (email, password) => {
      const user = state.staff.find(
        (u) => u.email.toLowerCase() === String(email || '').trim().toLowerCase() && u.password === password
      );
      if (!user) return { ok: false, error: 'Invalid email or password.' };
      if (!user.active) return { ok: false, error: 'This staff account is deactivated.' };
      setCurrentUser(user);
      setActiveModule('dashboard');
      notify(`Signed in as ${user.name} (${user.role})`);
      return { ok: true };
    },
    [state.staff, notify]
  );

  const loginAsUser = useCallback(
    (userId) => {
      const user = state.staff.find((u) => u.id === userId && u.active);
      if (!user) return;
      setCurrentUser(user);
      const allowed = user.role === 'Owner' || (state.rolePermissions?.[user.role]?.[activeModule] || []).includes('view');
      if (!allowed) setActiveModule('dashboard');
      notify(`Switched account to ${user.name} (${user.role})`);
    },
    [state.staff, state.rolePermissions, activeModule, notify]
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
    storageService.saveSession(null);
  }, []);

  const addLog = useCallback((prev, actionText) => {
    const entry = {
      id: generateId('log'),
      timestamp: new Date().toISOString(),
      user: currentUser?.name || 'System',
      action: actionText,
    };
    return [entry, ...(prev.auditLogs || [])].slice(0, 120);
  }, [currentUser]);

  // --- Generic Master Data CRUD ---
  const saveRecord = useCallback(
    (collection, record, label) => {
      setState((prev) => {
        const list = prev[collection] || [];
        const exists = record.id && list.some((r) => r.id === record.id);
        const updatedRecord = exists ? { ...list.find((r) => r.id === record.id), ...record } : { ...record, id: record.id || generateId(collection.slice(0, 3)) };
        const nextList = exists ? list.map((r) => (r.id === record.id ? updatedRecord : r)) : [updatedRecord, ...list];
        return {
          ...prev,
          [collection]: nextList,
          auditLogs: addLog(prev, `${exists ? 'Updated' : 'Created'} ${label}: ${updatedRecord.name || updatedRecord.jobNumber || updatedRecord.id}`),
        };
      });
      notify(`${label} saved successfully.`);
    },
    [addLog, notify]
  );

  const deleteRecord = useCallback(
    (collection, id, label) => {
      setState((prev) => {
        const target = (prev[collection] || []).find((r) => r.id === id);
        return {
          ...prev,
          [collection]: (prev[collection] || []).filter((r) => r.id !== id),
          auditLogs: addLog(prev, `Deleted ${label}: ${target?.name || target?.description || id}`),
        };
      });
      notify(`${label} deleted.`, 'info');
    },
    [addLog, notify]
  );

  // --- Purchases Workflow ---
  const validatePurchaseImeis = useCallback(
    (items, existingImeis, excludePurchaseId = null) => {
      const seen = new Set();
      for (const item of items) {
        if (!item.trackImei) continue;
        const imeisList = (item.imeis || []).map((i) => String(i).trim()).filter(Boolean);
        if (imeisList.length !== Number(item.qty)) {
          return `Please enter exactly ${item.qty} unique 15-digit IMEI(s) for ${item.productName}.`;
        }
        for (const imei of imeisList) {
          if (!isValidIMEI(imei)) {
            return `Invalid IMEI "${imei}" for ${item.productName}. Must be 15 numeric digits.`;
          }
          if (seen.has(imei)) {
            return `Duplicate IMEI "${imei}" entered within this purchase bill.`;
          }
          seen.add(imei);
          const dup = existingImeis.find(
            (e) => e.imei === imei && e.status !== 'cancelled' && e.purchaseId !== excludePurchaseId
          );
          if (dup) {
            return `IMEI "${imei}" is already registered in system (${dup.purchaseNumber}).`;
          }
        }
      }
      return null;
    },
    []
  );

  const savePurchase = useCallback(
    (purchaseData, targetStatus = 'draft') => {
      let result = { ok: false, error: null, purchase: null };
      setState((prev) => {
        const isEdit = Boolean(purchaseData.id && prev.purchases.some((p) => p.id === purchaseData.id));
        const existingPo = isEdit ? prev.purchases.find((p) => p.id === purchaseData.id) : null;

        if (existingPo && existingPo.status === 'confirmed' && targetStatus === 'confirmed') {
          result = { ok: false, error: 'Confirmed purchases cannot be overwritten directly. Cancel or create a purchase return.' };
          return prev;
        }

        if (targetStatus === 'confirmed') {
          const imeiErr = validatePurchaseImeis(purchaseData.items, prev.imeis, purchaseData.id);
          if (imeiErr) {
            result = { ok: false, error: imeiErr };
            return prev;
          }
        }

        const supplier = prev.suppliers.find((s) => s.id === purchaseData.supplierId);
        const poId = isEdit ? purchaseData.id : generateId('po');
        const poNumber =
          existingPo?.purchaseNumber ||
          purchaseData.purchaseNumber ||
          nextDocNumber(prev.settings.purchasePrefix || 'PO/26-27/', prev.purchases, 'purchaseNumber');

        const cleanedPurchase = {
          ...purchaseData,
          id: poId,
          purchaseNumber: poNumber,
          supplierName: supplier?.name || purchaseData.supplierName || 'Unknown Supplier',
          supplierStateCode: supplier?.stateCode || purchaseData.supplierStateCode || prev.settings.stateCode,
          status: targetStatus,
          createdBy: existingPo?.createdBy || currentUser?.name || 'Staff',
          createdAt: existingPo?.createdAt || new Date().toISOString(),
        };

        let nextProducts = prev.products;
        let nextImeis = prev.imeis;
        let nextPayments = prev.payments;

        if (targetStatus === 'confirmed') {
          // Register IMEIs for phones and increase stockQty for accessories
          const addedImeis = [];
          const qtyAdds = new Map();

          cleanedPurchase.items.forEach((item) => {
            if (item.trackImei) {
              (item.imeis || []).forEach((raw) => {
                const imei = String(raw).trim();
                addedImeis.push({
                  imei,
                  productId: item.productId,
                  productName: item.productName,
                  variant: item.variant || '',
                  purchaseId: poId,
                  purchaseNumber: poNumber,
                  purchaseDate: cleanedPurchase.date,
                  purchasePrice: Number(item.unitPrice) || 0,
                  supplierId: cleanedPurchase.supplierId,
                  supplierName: cleanedPurchase.supplierName,
                  status: 'in_stock',
                  saleId: null,
                  invoiceNumber: null,
                  customerId: null,
                  customerName: null,
                  soldDate: null,
                  warrantyExpiry: null,
                });
              });
            } else {
              qtyAdds.set(item.productId, (qtyAdds.get(item.productId) || 0) + (Number(item.qty) || 0));
            }
          });

          nextImeis = [...addedImeis, ...prev.imeis];
          nextProducts = prev.products.map((p) =>
            qtyAdds.has(p.id) ? { ...p, stockQty: (Number(p.stockQty) || 0) + qtyAdds.get(p.id) } : p
          );

          // Optional immediate payment at confirmation
          if (Number(purchaseData.initialPaid) > 0) {
            nextPayments = [
              {
                id: generateId('pay'),
                type: 'supplier_payment',
                partyId: cleanedPurchase.supplierId,
                partyName: cleanedPurchase.supplierName,
                refId: poId,
                refNumber: poNumber,
                date: cleanedPurchase.date,
                amount: round2(purchaseData.initialPaid),
                mode: purchaseData.paymentMode || 'Bank Transfer',
                reference: purchaseData.paymentRef || '',
                notes: 'Paid at purchase confirmation',
              },
              ...prev.payments,
            ];
          }
        }

        const nextPurchases = isEdit
          ? prev.purchases.map((p) => (p.id === poId ? cleanedPurchase : p))
          : [cleanedPurchase, ...prev.purchases];

        result = { ok: true, purchase: cleanedPurchase };
        return {
          ...prev,
          purchases: nextPurchases,
          products: nextProducts,
          imeis: nextImeis,
          payments: nextPayments,
          auditLogs: addLog(
            prev,
            `${targetStatus === 'confirmed' ? 'Confirmed' : 'Saved draft'} Purchase ${poNumber} (${cleanedPurchase.supplierName})`
          ),
        };
      });

      if (result.ok) {
        notify(
          targetStatus === 'confirmed'
            ? `Purchase ${result.purchase.purchaseNumber} confirmed — stock updated.`
            : `Draft purchase ${result.purchase.purchaseNumber} saved (stock unchanged).`
        );
      } else if (result.error) {
        notify(result.error, 'error');
      }
      return result;
    },
    [validatePurchaseImeis, currentUser, addLog, notify]
  );

  const cancelPurchase = useCallback(
    (purchaseId) => {
      let result = { ok: false, error: null };
      setState((prev) => {
        const po = prev.purchases.find((p) => p.id === purchaseId);
        if (!po || po.status === 'cancelled') {
          result = { ok: false, error: 'Purchase not found or already cancelled.' };
          return prev;
        }

        let nextProducts = prev.products;
        let nextImeis = prev.imeis;

        if (po.status === 'confirmed') {
          // Block cancel if any IMEI from this purchase was already sold
          const linkedImeis = prev.imeis.filter((i) => i.purchaseId === po.id);
          const alreadySold = linkedImeis.find((i) => i.status === 'sold');
          if (alreadySold) {
            result = {
              ok: false,
              error: `Cannot cancel ${po.purchaseNumber}: IMEI ${alreadySold.imei} is already sold (${alreadySold.invoiceNumber}). Return/cancel the sale first.`,
            };
            return prev;
          }

          // Check accessory stock availability before reversing
          for (const item of po.items) {
            if (!item.trackImei) {
              const prod = prev.products.find((p) => p.id === item.productId);
              if (prod && (Number(prod.stockQty) || 0) < (Number(item.qty) || 0)) {
                result = {
                  ok: false,
                  error: `Cannot cancel ${po.purchaseNumber}: insufficient remaining stock for ${item.productName}.`,
                };
                return prev;
              }
            }
          }

          const qtySubs = new Map();
          po.items.forEach((it) => {
            if (!it.trackImei) qtySubs.set(it.productId, (qtySubs.get(it.productId) || 0) + (Number(it.qty) || 0));
          });

          nextProducts = prev.products.map((p) =>
            qtySubs.has(p.id) ? { ...p, stockQty: Math.max(0, (Number(p.stockQty) || 0) - qtySubs.get(p.id)) } : p
          );
          nextImeis = prev.imeis.map((i) =>
            i.purchaseId === po.id ? { ...i, status: 'cancelled' } : i
          );
        }

        result = { ok: true };
        return {
          ...prev,
          purchases: prev.purchases.map((p) => (p.id === po.id ? { ...p, status: 'cancelled' } : p)),
          products: nextProducts,
          imeis: nextImeis,
          auditLogs: addLog(prev, `Cancelled Purchase ${po.purchaseNumber} (stock reversed)`),
        };
      });

      if (result.ok) notify('Purchase cancelled and stock reversed.', 'info');
      else if (result.error) notify(result.error, 'error');
      return result;
    },
    [addLog, notify]
  );

  const createPurchaseReturn = useCallback(
    ({ purchaseId, date, reason, items }) => {
      let result = { ok: false, error: null };
      setState((prev) => {
        const po = prev.purchases.find((p) => p.id === purchaseId && p.status === 'confirmed');
        if (!po) {
          result = { ok: false, error: 'Only confirmed purchases can be returned.' };
          return prev;
        }
        if (!items || !items.length) {
          result = { ok: false, error: 'Select at least one item to return.' };
          return prev;
        }

        const returnNumber = nextDocNumber(
          prev.settings.purchaseReturnPrefix || 'DN/26-27/',
          prev.purchaseReturns,
          'returnNumber'
        );

        const imeiSet = new Set();
        const qtySubs = new Map();

        for (const it of items) {
          if (it.trackImei) {
            for (const im of it.imeis || []) {
              const rec = prev.imeis.find((e) => e.imei === im && e.purchaseId === purchaseId);
              if (!rec || rec.status !== 'in_stock') {
                result = { ok: false, error: `IMEI ${im} is not currently in stock for return.` };
                return prev;
              }
              imeiSet.add(im);
            }
          } else {
            const prod = prev.products.find((p) => p.id === it.productId);
            if (!prod || (Number(prod.stockQty) || 0) < Number(it.qty)) {
              result = { ok: false, error: `Insufficient stock to return ${it.productName}.` };
              return prev;
            }
            qtySubs.set(it.productId, (qtySubs.get(it.productId) || 0) + Number(it.qty));
          }
        }

        const newReturn = {
          id: generateId('pr'),
          returnNumber,
          purchaseId: po.id,
          purchaseNumber: po.purchaseNumber,
          supplierId: po.supplierId,
          supplierName: po.supplierName,
          supplierStateCode: po.supplierStateCode,
          date: date || todayISO(),
          reason: reason || 'Defective / Excess stock returned to supplier',
          status: 'confirmed',
          items,
          createdBy: currentUser?.name || 'Staff',
        };

        result = { ok: true, returnNumber };
        return {
          ...prev,
          purchaseReturns: [newReturn, ...prev.purchaseReturns],
          imeis: prev.imeis.map((e) =>
            imeiSet.has(e.imei) ? { ...e, status: 'returned_to_supplier' } : e
          ),
          products: prev.products.map((p) =>
            qtySubs.has(p.id) ? { ...p, stockQty: Math.max(0, (Number(p.stockQty) || 0) - qtySubs.get(p.id)) } : p
          ),
          auditLogs: addLog(prev, `Created Purchase Return ${returnNumber} against ${po.purchaseNumber}`),
        };
      });

      if (result.ok) notify(`Purchase return ${result.returnNumber} recorded — stock & payable adjusted.`);
      else if (result.error) notify(result.error, 'error');
      return result;
    },
    [currentUser, addLog, notify]
  );

  // --- Sales & Billing Workflow ---
  const saveSale = useCallback(
    (saleData, targetStatus = 'draft') => {
      let result = { ok: false, error: null, sale: null };
      setState((prev) => {
        const isEdit = Boolean(saleData.id && prev.sales.some((s) => s.id === saleData.id));
        const existingInv = isEdit ? prev.sales.find((s) => s.id === saleData.id) : null;

        if (existingInv && existingInv.status === 'confirmed' && targetStatus === 'confirmed') {
          result = { ok: false, error: 'Confirmed invoices cannot be edited directly. Use Sales Return or Cancel.' };
          return prev;
        }
        if (!saleData.items || !saleData.items.length) {
          result = { ok: false, error: 'Add at least one product to the invoice.' };
          return prev;
        }

        const customer = prev.customers.find((c) => c.id === saleData.customerId);
        const invId = isEdit ? saleData.id : generateId('inv');
        const invNumber =
          existingInv?.invoiceNumber ||
          saleData.invoiceNumber ||
          nextDocNumber(prev.settings.invoicePrefix || 'ST/26-27/', prev.sales, 'invoiceNumber');

        // Validate stock and IMEIs strictly on confirmation
        const soldImeiSet = new Set();
        const qtyDeductions = new Map();

        if (targetStatus === 'confirmed') {
          for (const item of saleData.items) {
            const qty = Number(item.qty) || 0;
            if (qty <= 0) {
              result = { ok: false, error: `Quantity for ${item.productName} must be greater than zero.` };
              return prev;
            }
            if (item.trackImei) {
              const chosenImeis = (item.imeis || []).filter(Boolean);
              if (chosenImeis.length !== qty) {
                result = { ok: false, error: `Select exactly ${qty} available IMEI(s) for ${item.productName}.` };
                return prev;
              }
              for (const imei of chosenImeis) {
                if (soldImeiSet.has(imei)) {
                  result = { ok: false, error: `IMEI ${imei} cannot be selected twice on the same invoice.` };
                  return prev;
                }
                const rec = prev.imeis.find((e) => e.imei === imei);
                if (!rec) {
                  result = { ok: false, error: `IMEI ${imei} does not exist in inventory.` };
                  return prev;
                }
                if (rec.status !== 'in_stock') {
                  result = { ok: false, error: `IMEI ${imei} is already ${rec.status.replace(/_/g, ' ')} and cannot be sold twice.` };
                  return prev;
                }
                soldImeiSet.add(imei);
              }
            } else {
              const prod = prev.products.find((p) => p.id === item.productId);
              const totalReq = (qtyDeductions.get(item.productId) || 0) + qty;
              if (!prod || (Number(prod.stockQty) || 0) < totalReq) {
                result = {
                  ok: false,
                  error: `Insufficient stock for ${item.productName}. Available: ${prod?.stockQty || 0}.`,
                };
                return prev;
              }
              qtyDeductions.set(item.productId, totalReq);
            }
          }
        }

        const cleanedSale = {
          ...saleData,
          id: invId,
          invoiceNumber: invNumber,
          customerName: customer?.name || saleData.customerName || 'Walk-in Customer',
          customerPhone: customer?.phone || saleData.customerPhone || '',
          placeOfSupplyStateCode: saleData.placeOfSupplyStateCode || customer?.stateCode || prev.settings.stateCode,
          status: targetStatus,
          createdBy: existingInv?.createdBy || currentUser?.name || 'Staff',
          createdAt: existingInv?.createdAt || new Date().toISOString(),
        };

        let nextImeis = prev.imeis;
        let nextProducts = prev.products;
        let nextPayments = prev.payments;

        if (targetStatus === 'confirmed') {
          const productMap = new Map(prev.products.map((p) => [p.id, p]));
          nextImeis = prev.imeis.map((rec) => {
            if (!soldImeiSet.has(rec.imei)) return rec;
            const prod = productMap.get(rec.productId);
            const warrantyMonths = Number(prod?.warrantyMonths) || 12;
            const exp = new Date(cleanedSale.date);
            exp.setMonth(exp.getMonth() + warrantyMonths);
            return {
              ...rec,
              status: 'sold',
              saleId: invId,
              invoiceNumber: invNumber,
              customerId: cleanedSale.customerId,
              customerName: cleanedSale.customerName,
              soldDate: cleanedSale.date,
              warrantyExpiry: exp.toISOString().slice(0, 10),
            };
          });

          nextProducts = prev.products.map((p) =>
            qtyDeductions.has(p.id)
              ? { ...p, stockQty: Math.max(0, (Number(p.stockQty) || 0) - qtyDeductions.get(p.id)) }
              : p
          );

          const initialPaid = Number(saleData.initialPaid) || 0;
          if (initialPaid > 0) {
            nextPayments = [
              {
                id: generateId('pay'),
                type: 'customer_receipt',
                partyId: cleanedSale.customerId,
                partyName: cleanedSale.customerName,
                refId: invId,
                refNumber: invNumber,
                date: cleanedSale.date,
                amount: round2(initialPaid),
                mode: cleanedSale.paymentMode || 'UPI',
                reference: saleData.paymentRef || '',
                notes: 'Payment collected on invoice confirmation',
              },
              ...prev.payments,
            ];
          }
        }

        const nextSales = isEdit
          ? prev.sales.map((s) => (s.id === invId ? cleanedSale : s))
          : [cleanedSale, ...prev.sales];

        result = { ok: true, sale: cleanedSale };
        return {
          ...prev,
          sales: nextSales,
          imeis: nextImeis,
          products: nextProducts,
          payments: nextPayments,
          auditLogs: addLog(
            prev,
            `${targetStatus === 'confirmed' ? 'Confirmed' : 'Saved draft'} Invoice ${invNumber} (${cleanedSale.customerName})`
          ),
        };
      });

      if (result.ok) {
        notify(
          targetStatus === 'confirmed'
            ? `Invoice ${result.sale.invoiceNumber} confirmed — stock & IMEIs updated.`
            : `Draft invoice ${result.sale.invoiceNumber} saved (stock unchanged).`
        );
      } else if (result.error) {
        notify(result.error, 'error');
      }
      return result;
    },
    [currentUser, addLog, notify]
  );

  const cancelSale = useCallback(
    (saleId) => {
      let result = { ok: false, error: null };
      setState((prev) => {
        const inv = prev.sales.find((s) => s.id === saleId);
        if (!inv || inv.status === 'cancelled') {
          result = { ok: false, error: 'Invoice not found or already cancelled.' };
          return prev;
        }
        let nextImeis = prev.imeis;
        let nextProducts = prev.products;

        if (inv.status === 'confirmed') {
          const soldImeis = new Set();
          const qtyAdds = new Map();
          inv.items.forEach((it) => {
            if (it.trackImei) {
              (it.imeis || []).forEach((im) => soldImeis.add(im));
            } else {
              qtyAdds.set(it.productId, (qtyAdds.get(it.productId) || 0) + (Number(it.qty) || 0));
            }
          });

          nextImeis = prev.imeis.map((rec) =>
            soldImeis.has(rec.imei)
              ? {
                  ...rec,
                  status: 'in_stock',
                  saleId: null,
                  invoiceNumber: null,
                  customerId: null,
                  customerName: null,
                  soldDate: null,
                  warrantyExpiry: null,
                }
              : rec
          );
          nextProducts = prev.products.map((p) =>
            qtyAdds.has(p.id) ? { ...p, stockQty: (Number(p.stockQty) || 0) + qtyAdds.get(p.id) } : p
          );
        }

        result = { ok: true };
        return {
          ...prev,
          sales: prev.sales.map((s) => (s.id === inv.id ? { ...s, status: 'cancelled' } : s)),
          imeis: nextImeis,
          products: nextProducts,
          auditLogs: addLog(prev, `Cancelled Invoice ${inv.invoiceNumber} (stock restored)`),
        };
      });

      if (result.ok) notify('Invoice cancelled and stock restored.', 'info');
      else if (result.error) notify(result.error, 'error');
      return result;
    },
    [addLog, notify]
  );

  const createSalesReturn = useCallback(
    ({ invoiceId, date, reason, items, restock = true }) => {
      let result = { ok: false, error: null };
      setState((prev) => {
        const inv = prev.sales.find((s) => s.id === invoiceId && s.status === 'confirmed');
        if (!inv) {
          result = { ok: false, error: 'Only confirmed invoices can have sales returns.' };
          return prev;
        }
        if (!items || !items.length) {
          result = { ok: false, error: 'Select at least one item to return.' };
          return prev;
        }

        const returnNumber = nextDocNumber(
          prev.settings.returnPrefix || 'CN/26-27/',
          prev.salesReturns,
          'returnNumber'
        );

        const imeiSet = new Set();
        const qtyAdds = new Map();

        items.forEach((it) => {
          if (it.trackImei) {
            (it.imeis || []).forEach((im) => imeiSet.add(im));
          } else {
            qtyAdds.set(it.productId, (qtyAdds.get(it.productId) || 0) + Number(it.qty));
          }
        });

        const newReturn = {
          id: generateId('sr'),
          returnNumber,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          customerId: inv.customerId,
          customerName: inv.customerName,
          placeOfSupplyStateCode: inv.placeOfSupplyStateCode,
          date: date || todayISO(),
          reason: reason || 'Customer return / Credit Note issued',
          restock,
          status: 'confirmed',
          items,
          createdBy: currentUser?.name || 'Staff',
        };

        result = { ok: true, returnNumber };
        return {
          ...prev,
          salesReturns: [newReturn, ...prev.salesReturns],
          imeis: prev.imeis.map((rec) =>
            imeiSet.has(rec.imei)
              ? {
                  ...rec,
                  status: restock ? 'in_stock' : 'warranty_hold',
                  saleId: null,
                  invoiceNumber: null,
                  customerId: null,
                  customerName: null,
                  soldDate: null,
                  warrantyExpiry: null,
                }
              : rec
          ),
          products: restock
            ? prev.products.map((p) =>
                qtyAdds.has(p.id) ? { ...p, stockQty: (Number(p.stockQty) || 0) + qtyAdds.get(p.id) } : p
              )
            : prev.products,
          auditLogs: addLog(prev, `Issued Credit Note ${returnNumber} against ${inv.invoiceNumber}`),
        };
      });

      if (result.ok) notify(`Credit note ${result.returnNumber} issued — stock & ledger updated.`);
      else if (result.error) notify(result.error, 'error');
      return result;
    },
    [currentUser, addLog, notify]
  );

  // --- Inventory Stock Adjustment ---
  const adjustAccessoryStock = useCallback(
    ({ productId, delta, reason }) => {
      setState((prev) => {
        const prod = prev.products.find((p) => p.id === productId);
        if (!prod || prod.trackImei) return prev;
        const prevQty = Number(prod.stockQty) || 0;
        const nextQty = Math.max(0, prevQty + Number(delta));
        const adj = {
          id: generateId('adj'),
          date: todayISO(),
          productId,
          productName: prod.name,
          previousQty: prevQty,
          delta: nextQty - prevQty,
          newQty: nextQty,
          reason: reason || 'Manual stock reconciliation',
          user: currentUser?.name || 'Staff',
        };
        return {
          ...prev,
          products: prev.products.map((p) => (p.id === productId ? { ...p, stockQty: nextQty } : p)),
          stockAdjustments: [adj, ...(prev.stockAdjustments || [])],
          auditLogs: addLog(prev, `Adjusted stock for ${prod.name}: ${prevQty} → ${nextQty} (${adj.reason})`),
        };
      });
      notify('Stock quantity updated and logged.');
    },
    [currentUser, addLog, notify]
  );

  // --- Payments & Expenses ---
  const recordPayment = useCallback(
    (paymentData) => {
      setState((prev) => {
        let refNumber = paymentData.refNumber || '';
        if (paymentData.refId) {
          if (paymentData.type === 'customer_receipt') {
            const inv = prev.sales.find((s) => s.id === paymentData.refId);
            if (inv) refNumber = inv.invoiceNumber;
          } else {
            const po = prev.purchases.find((p) => p.id === paymentData.refId);
            if (po) refNumber = po.purchaseNumber;
          }
        }
        const newPayment = {
          ...paymentData,
          id: generateId('pay'),
          refNumber,
          amount: round2(paymentData.amount),
          date: paymentData.date || todayISO(),
        };
        return {
          ...prev,
          payments: [newPayment, ...prev.payments],
          auditLogs: addLog(
            prev,
            `Recorded ${newPayment.type === 'customer_receipt' ? 'receipt from' : 'payment to'} ${newPayment.partyName}: ₹${newPayment.amount}`
          ),
        };
      });
      notify('Payment recorded and balance updated.');
    },
    [addLog, notify]
  );

  const deletePayment = useCallback(
    (paymentId) => {
      setState((prev) => {
        const target = prev.payments.find((p) => p.id === paymentId);
        return {
          ...prev,
          payments: prev.payments.filter((p) => p.id !== paymentId),
          auditLogs: addLog(prev, `Deleted payment entry (${target?.partyName || paymentId})`),
        };
      });
      notify('Payment entry deleted.', 'info');
    },
    [addLog, notify]
  );

  // --- Warranty / Service Job ---
  const saveWarrantyJob = useCallback(
    (jobData) => {
      setState((prev) => {
        const isEdit = Boolean(jobData.id && prev.warranties.some((w) => w.id === jobData.id));
        const jobNumber =
          jobData.jobNumber ||
          nextDocNumber(prev.settings.jobPrefix || 'JOB/26-27/', prev.warranties, 'jobNumber');
        const cleaned = {
          ...jobData,
          id: isEdit ? jobData.id : generateId('war'),
          jobNumber,
        };
        const nextList = isEdit
          ? prev.warranties.map((w) => (w.id === cleaned.id ? cleaned : w))
          : [cleaned, ...prev.warranties];
        return {
          ...prev,
          warranties: nextList,
          auditLogs: addLog(prev, `${isEdit ? 'Updated' : 'Created'} Service Job ${jobNumber} (${cleaned.status})`),
        };
      });
      notify('Service job saved.');
    },
    [addLog, notify]
  );

  // --- Settings & Permissions ---
  const updateSettings = useCallback(
    (partial) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...partial },
        auditLogs: addLog(prev, 'Updated store settings & GST details'),
      }));
      notify('Store settings updated.');
    },
    [addLog, notify]
  );

  const updateRolePermissions = useCallback(
    (roleName, moduleKey, actions) => {
      setState((prev) => ({
        ...prev,
        rolePermissions: {
          ...prev.rolePermissions,
          [roleName]: {
            ...prev.rolePermissions[roleName],
            [moduleKey]: actions,
          },
        },
        auditLogs: addLog(prev, `Updated permissions for ${roleName} on ${moduleKey}`),
      }));
      notify(`Updated ${roleName} access rules.`);
    },
    [addLog, notify]
  );

  const exportBackup = useCallback(() => {
    storageService.exportJSON(state);
    notify('JSON backup downloaded.');
  }, [state, notify]);

  const importBackup = useCallback(
    (jsonObject) => {
      if (!jsonObject || !jsonObject.settings || !Array.isArray(jsonObject.products)) {
        notify('Invalid backup file structure.', 'error');
        return false;
      }
      setState(jsonObject);
      if (jsonObject.staff?.length) setCurrentUser(jsonObject.staff[0]);
      notify('Backup restored successfully.');
      return true;
    },
    [notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = storageService.resetState();
    setState(fresh);
    setCurrentUser(fresh.staff[0]);
    setActiveModule('dashboard');
    notify('Demo data reset to factory FY 2026-27 defaults.', 'info');
  }, [notify]);

  const value = useMemo(
    () => ({
      state,
      currentUser,
      activeModule,
      moduleSubIntent,
      toasts,
      confirmState,
      navigate,
      clearIntent,
      can,
      login,
      loginAsUser,
      logout,
      notify,
      dismissToast,
      requestConfirm,
      closeConfirm,
      saveRecord,
      deleteRecord,
      savePurchase,
      cancelPurchase,
      createPurchaseReturn,
      saveSale,
      cancelSale,
      createSalesReturn,
      adjustAccessoryStock,
      recordPayment,
      deletePayment,
      saveWarrantyJob,
      updateSettings,
      updateRolePermissions,
      exportBackup,
      importBackup,
      resetDemoData,
      getInvoiceTotals: (inv) => getInvoiceTotals(inv, state.settings),
      getPurchaseTotals: (po) => getPurchaseTotals(po, state.settings),
    }),
    [
      state,
      currentUser,
      activeModule,
      moduleSubIntent,
      toasts,
      confirmState,
      navigate,
      clearIntent,
      can,
      login,
      loginAsUser,
      logout,
      notify,
      dismissToast,
      requestConfirm,
      closeConfirm,
      saveRecord,
      deleteRecord,
      savePurchase,
      cancelPurchase,
      createPurchaseReturn,
      saveSale,
      cancelSale,
      createSalesReturn,
      adjustAccessoryStock,
      recordPayment,
      deletePayment,
      saveWarrantyJob,
      updateSettings,
      updateRolePermissions,
      exportBackup,
      importBackup,
      resetDemoData,
    ]
  );

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>;
}

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
