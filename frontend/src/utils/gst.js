import { round2 } from './format';

/**
 * Computes GST breakdown for a single line item.
 * @param {object} item - { qty, unitPrice, discount, gstRate }
 * @param {boolean} isInterState - true => IGST, false => CGST + SGST
 */
export function calculateLineGST(item, isInterState = false) {
  const qty = Math.max(0, Number(item.qty) || 0);
  const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
  const gross = round2(qty * unitPrice);

  let discount = Math.max(0, Number(item.discount) || 0);
  if (item.discountType === 'percent') {
    discount = round2((gross * Math.min(100, discount)) / 100);
  }
  discount = Math.min(discount, gross);

  const taxableValue = round2(gross - discount);
  const gstRate = Math.max(0, Number(item.gstRate) || 0);
  const taxAmount = round2((taxableValue * gstRate) / 100);

  const cgstRate = isInterState ? 0 : round2(gstRate / 2);
  const sgstRate = isInterState ? 0 : round2(gstRate / 2);
  const igstRate = isInterState ? gstRate : 0;

  const cgst = isInterState ? 0 : round2(taxAmount / 2);
  const sgst = isInterState ? 0 : round2(taxAmount - cgst);
  const igst = isInterState ? taxAmount : 0;

  const total = round2(taxableValue + taxAmount);

  return {
    qty,
    unitPrice,
    gross,
    discount,
    taxableValue,
    gstRate,
    taxAmount,
    cgstRate,
    sgstRate,
    igstRate,
    cgst,
    sgst,
    igst,
    total,
  };
}

/**
 * Computes full invoice/purchase totals and HSN tax summary.
 */
export function calculateDocumentTotals(items = [], shopStateCode = '08', partyStateCode = '08', extraDiscount = 0) {
  const isInterState = String(shopStateCode || '08').padStart(2, '0') !== String(partyStateCode || shopStateCode || '08').padStart(2, '0');

  let subTotal = 0;
  let itemDiscountTotal = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let taxTotal = 0;
  let rawGrandTotal = 0;

  const hsnMap = new Map();

  const computedItems = items.map((item) => {
    const calc = calculateLineGST(item, isInterState);
    subTotal = round2(subTotal + calc.gross);
    itemDiscountTotal = round2(itemDiscountTotal + calc.discount);
    taxableTotal = round2(taxableTotal + calc.taxableValue);
    cgstTotal = round2(cgstTotal + calc.cgst);
    sgstTotal = round2(sgstTotal + calc.sgst);
    igstTotal = round2(igstTotal + calc.igst);
    taxTotal = round2(taxTotal + calc.taxAmount);
    rawGrandTotal = round2(rawGrandTotal + calc.total);

    const hsnKey = `${item.hsnCode || '8517'}_${calc.gstRate}`;
    const existing = hsnMap.get(hsnKey) || {
      hsnCode: item.hsnCode || '8517',
      gstRate: calc.gstRate,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
    };
    existing.taxableValue = round2(existing.taxableValue + calc.taxableValue);
    existing.cgst = round2(existing.cgst + calc.cgst);
    existing.sgst = round2(existing.sgst + calc.sgst);
    existing.igst = round2(existing.igst + calc.igst);
    existing.totalTax = round2(existing.totalTax + calc.taxAmount);
    hsnMap.set(hsnKey, existing);

    return { ...item, ...calc };
  });

  const billDiscount = Math.min(round2(Math.max(0, Number(extraDiscount) || 0)), rawGrandTotal);
  const netBeforeRound = round2(rawGrandTotal - billDiscount);
  const grandTotal = Math.round(netBeforeRound);
  const roundOff = round2(grandTotal - netBeforeRound);

  return {
    isInterState,
    items: computedItems,
    subTotal,
    itemDiscountTotal,
    extraDiscount: billDiscount,
    discountTotal: round2(itemDiscountTotal + billDiscount),
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    roundOff,
    grandTotal,
    hsnSummary: Array.from(hsnMap.values()),
  };
}

export function isValidIMEI(imei) {
  const cleaned = String(imei || '').trim();
  return /^\d{15}$/.test(cleaned);
}

export function isValidPhone(phone) {
  const cleaned = String(phone || '').replace(/[\s\-+]/g, '');
  return /^(\d{10}|91\d{10})$/.test(cleaned);
}

export function isValidGSTIN(gstin) {
  if (!gstin || !String(gstin).trim()) return true; // optional for retail B2C
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(String(gstin).trim().toUpperCase());
}

export function generateValidIMEI(tacPrefix = '35849209', seq = 100001) {
  const base14 = `${tacPrefix}${String(seq).padStart(6, '0')}`.slice(0, 14);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = Number(base14[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${base14}${check}`;
}
