import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate, formatINR, getStateName, numberToWordsINR } from './format';

function pdfAmt(val) {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function pdfCurrency(val) {
  return `Rs. ${pdfAmt(val)}`;
}

/**
 * Builds an authoritative A4 Indian GST Tax Invoice jsPDF document.
 * All column widths sum exactly to usable width (190mm on A4 with 10mm margins).
 */
export function buildInvoicePDFDoc({ invoice, customer, settings, totals, paidAmount = 0, balanceAmount = 0 }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const m = 10; // outer margin
  const contentW = pageW - m * 2; // 190
  const innerPad = 4;

  // Outer crisp invoice border frame
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.rect(m, m, contentW, pageH - m * 2);

  // Top accent bar
  doc.setFillColor(15, 23, 42);
  doc.rect(m, m, contentW, 2.2, 'F');

  // --- HEADER SECTION ---
  const hTop = m + 2.2;
  const hHeight = 32;

  // Logo emblem (blue square with crisp white ST)
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(m + innerPad, hTop + 4.5, 11, 11, 1.8, 1.8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('ST', m + innerPad + 5.5, hTop + 11.7, { align: 'center' });

  // Shop Name & Details (left)
  const infoX = m + innerPad + 14.5;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(settings.shopName || 'SmartTech Mobile Store', infoX, hTop + 8.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(
    `${settings.address}, ${settings.city}, ${settings.state} - ${settings.pincode}`,
    96
  );
  doc.text(addrLines, infoX, hTop + 13);
  const contactY = hTop + 13 + addrLines.length * 3.5;
  doc.text(`Phone: ${settings.phone}  |  Email: ${settings.email}`, infoX, contactY);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(`GSTIN: ${settings.gstin}${settings.pan ? `   |   PAN: ${settings.pan}` : ''}`, infoX, contactY + 4.2);

  // Right: TAX INVOICE label + metadata table
  const rightX = m + contentW - innerPad;
  doc.setTextColor(29, 78, 216);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('TAX INVOICE', rightX, hTop + 8.5, { align: 'right' });

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text('ORIGINAL FOR RECIPIENT', rightX, hTop + 12.6, { align: 'right' });

  const metaBoxW = 66;
  const metaBoxX = rightX - metaBoxW;
  const metaRows = [
    ['Invoice No.', invoice.invoiceNumber],
    ['Date', formatDate(invoice.date)],
    ['Status', String(invoice.status || 'confirmed').toUpperCase()],
  ];
  autoTable(doc, {
    startY: hTop + 14.5,
    margin: { left: metaBoxX, right: m + innerPad },
    tableWidth: metaBoxW,
    body: metaRows,
    theme: 'plain',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 0.7, bottom: 0.7, left: 1.5, right: 1.5 },
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { textColor: [100, 116, 139], fontStyle: 'normal', halign: 'left', cellWidth: 23 },
      1: { textColor: [15, 23, 42], fontStyle: 'bold', halign: 'right', cellWidth: 43 },
    },
  });

  const divider1Y = Math.max(hTop + hHeight, doc.lastAutoTable.finalY + 3);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(m, divider1Y, m + contentW, divider1Y);

  // --- BILL TO & SUPPLY DETAILS GRID ---
  const boxH = 26;
  const halfW = contentW / 2;

  doc.setFillColor(248, 250, 252);
  doc.rect(m, divider1Y, contentW, boxH, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(m + halfW, divider1Y, m + halfW, divider1Y + boxH);
  doc.line(m, divider1Y + boxH, m + contentW, divider1Y + boxH);

  // Left: Bill To
  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', m + innerPad, divider1Y + 4.8);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(customer?.name || invoice.customerName || 'Walk-in Customer', m + innerPad, divider1Y + 9.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(51, 65, 85);
  const billAddr = customer?.address ? `${customer.address}${customer.city ? `, ${customer.city}` : ''}` : 'Counter Retail Sale';
  doc.text(doc.splitTextToSize(billAddr, halfW - 10).slice(0, 1), m + innerPad, divider1Y + 14);
  doc.text(`Phone: ${customer?.phone || invoice.customerPhone || '-'}`, m + innerPad, divider1Y + 18.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`GSTIN: ${customer?.gstin || 'Unregistered / Consumer'}`, m + innerPad, divider1Y + 22.4);

  // Right: Supply Details
  const rStart = m + halfW + innerPad;
  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('SUPPLY & PAYMENT DETAILS', rStart, divider1Y + 4.8);

  const posLabel = getStateName(invoice.placeOfSupplyStateCode || customer?.stateCode || settings.stateCode);
  autoTable(doc, {
    startY: divider1Y + 6.5,
    margin: { left: rStart - 1, right: m + innerPad },
    tableWidth: halfW - innerPad * 2 + 1,
    body: [
      ['Place of Supply', posLabel],
      ['Tax Regime', totals.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'],
      ['Payment Mode', invoice.paymentMode || 'UPI'],
      ['Financial Year', settings.financialYear || '2026-27'],
    ],
    theme: 'plain',
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 0.75, bottom: 0.75, left: 1, right: 1 },
    },
    columnStyles: {
      0: { textColor: [100, 116, 139], cellWidth: 32 },
      1: { textColor: [15, 23, 42], fontStyle: 'bold', halign: 'right' },
    },
  });

  // --- LINE ITEMS TABLE (exact sum = 190mm) ---
  const itemRows = totals.items.map((item, idx) => {
    const imeiStr = item.imeis && item.imeis.length > 0 ? `\nIMEI: ${item.imeis.join(', ')}` : '';
    const variantStr = item.variant ? ` (${item.variant})` : '';
    const gstText = totals.isInterState
      ? `IGST ${item.igstRate}%\n${pdfAmt(item.igst)}`
      : `C${item.cgstRate}% + S${item.sgstRate}%\n${pdfAmt(item.cgst + item.sgst)}`;

    return [
      String(idx + 1),
      `${item.productName}${variantStr}${imeiStr}`,
      item.hsnCode || '8517',
      String(item.qty),
      pdfAmt(item.unitPrice),
      item.discount > 0 ? pdfAmt(item.discount) : '-',
      pdfAmt(item.taxableValue),
      gstText,
      pdfAmt(item.total),
    ];
  });

  autoTable(doc, {
    startY: divider1Y + boxH,
    margin: { left: m, right: m },
    tableWidth: contentW,
    head: [['#', 'Description & IMEI / Serial', 'HSN', 'Qty', 'Rate (Rs.)', 'Disc.', 'Taxable', 'GST', 'Amount (Rs.)']],
    body: itemRows,
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.2,
      fontStyle: 'bold',
      cellPadding: { top: 2.8, bottom: 2.8, left: 2, right: 2 },
      lineColor: [15, 23, 42],
      lineWidth: 0.2,
    },
    styles: {
      fontSize: 7.3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      cellPadding: { top: 2.8, bottom: 2.8, left: 2, right: 2 },
      valign: 'top',
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [250, 252, 255],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 62, halign: 'left' },
      2: { cellWidth: 14, halign: 'center' },
      3: { cellWidth: 10, halign: 'center' },
      4: { cellWidth: 20, halign: 'right' },
      5: { cellWidth: 15, halign: 'right' },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 20, halign: 'right' },
      8: { cellWidth: 21, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] },
    },
  });

  // --- HSN SUMMARY (left 108mm) & TOTALS (right 76mm) ---
  const afterItemsY = doc.lastAutoTable.finalY + 5;
  const hsnW = 108;
  const gapW = 6;
  const totalsW = contentW - hsnW - gapW - innerPad * 2; // 68mm
  const totalsX = m + innerPad + hsnW + gapW;

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('HSN / SAC TAX SUMMARY', m + innerPad, afterItemsY);

  const hsnHead = totals.isInterState
    ? [['HSN', 'Taxable (Rs.)', 'IGST %', 'IGST (Rs.)']]
    : [['HSN', 'Taxable (Rs.)', 'CGST', 'SGST', 'Total Tax']];

  const hsnBody = totals.hsnSummary.map((h) =>
    totals.isInterState
      ? [h.hsnCode, pdfAmt(h.taxableValue), `${h.gstRate}%`, pdfAmt(h.igst)]
      : [h.hsnCode, pdfAmt(h.taxableValue), pdfAmt(h.cgst), pdfAmt(h.sgst), pdfAmt(h.totalTax)]
  );

  autoTable(doc, {
    startY: afterItemsY + 2,
    margin: { left: m + innerPad },
    tableWidth: hsnW,
    head: hsnHead,
    body: hsnBody,
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontSize: 6.9,
      fontStyle: 'bold',
      cellPadding: 1.8,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    styles: {
      fontSize: 6.9,
      textColor: [30, 41, 59],
      cellPadding: 1.8,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    columnStyles: totals.isInterState
      ? {
          0: { cellWidth: 20 },
          1: { cellWidth: 34, halign: 'right' },
          2: { cellWidth: 20, halign: 'right' },
          3: { cellWidth: 34, halign: 'right' },
        }
      : {
          0: { cellWidth: 16 },
          1: { cellWidth: 26, halign: 'right' },
          2: { cellWidth: 21, halign: 'right' },
          3: { cellWidth: 21, halign: 'right' },
          4: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
        },
  });
  const hsnEndY = doc.lastAutoTable.finalY;

  // Amount in words placed directly under HSN summary
  const wordsY = hsnEndY + 4;
  const wordsText = numberToWordsINR(totals.grandTotal);
  const wordsLines = doc.splitTextToSize(wordsText, hsnW - 6);
  const wordsBoxH = Math.max(12, 6.5 + wordsLines.length * 3.8);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(m + innerPad, wordsY, hsnW, wordsBoxH, 'FD');
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT IN WORDS', m + innerPad + 3, wordsY + 4.2);
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(wordsLines, m + innerPad + 3, wordsY + 8.4);

  // Right: Totals Table
  const totalsRows = [['Sub Total', pdfCurrency(totals.subTotal)]];
  if (totals.discountTotal > 0) {
    totalsRows.push(['Discount', `- ${pdfCurrency(totals.discountTotal)}`]);
  }
  totalsRows.push(['Taxable Amount', pdfCurrency(totals.taxableTotal)]);
  if (totals.isInterState) {
    totalsRows.push(['IGST', pdfCurrency(totals.igstTotal)]);
  } else {
    totalsRows.push(['CGST', pdfCurrency(totals.cgstTotal)]);
    totalsRows.push(['SGST', pdfCurrency(totals.sgstTotal)]);
  }
  totalsRows.push(['Round Off', pdfCurrency(totals.roundOff)]);
  const grandIdx = totalsRows.length;
  totalsRows.push(['Grand Total', pdfCurrency(totals.grandTotal)]);
  totalsRows.push(['Paid Amount', pdfCurrency(paidAmount)]);
  const balIdx = totalsRows.length;
  totalsRows.push(['Balance Due', pdfCurrency(balanceAmount)]);

  autoTable(doc, {
    startY: afterItemsY + 2,
    margin: { left: totalsX },
    tableWidth: totalsW,
    body: totalsRows,
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      textColor: [51, 65, 85],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      cellPadding: { top: 1.7, bottom: 1.7, left: 2.5, right: 2.5 },
    },
    columnStyles: {
      0: { cellWidth: 29, halign: 'left' },
      1: { cellWidth: totalsW - 29, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] },
    },
    didParseCell(data) {
      if (data.row.index === grandIdx) {
        data.cell.styles.fillColor = [239, 246, 255];
        data.cell.styles.textColor = [29, 78, 216];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 8.4;
        data.cell.styles.cellPadding = { top: 2.3, bottom: 2.3, left: 2.5, right: 2.5 };
      }
      if (data.row.index === grandIdx + 1) {
        data.cell.styles.textColor = [21, 128, 61];
      }
      if (data.row.index === balIdx && balanceAmount > 0) {
        data.cell.styles.textColor = [185, 28, 28];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // --- FOOTER: BANK DETAILS, TERMS & AUTHORISED SIGNATORY ---
  const footTop = Math.max(wordsY + wordsBoxH, doc.lastAutoTable.finalY) + 8;
  const footDividerY = Math.min(footTop, pageH - m - 46);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(m, footDividerY, m + contentW, footDividerY);

  const fContentY = footDividerY + 5;
  doc.setFontSize(7.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('BANK & UPI DETAILS', m + innerPad, fContentY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`Bank: ${settings.bankName}`, m + innerPad, fContentY + 4.2);
  doc.text(`A/c No: ${settings.accountNumber}   |   IFSC: ${settings.ifscCode}`, m + innerPad, fContentY + 8);
  doc.text(`UPI ID: ${settings.upiId || 'smarttech.jaipur@icici'}`, m + innerPad, fContentY + 11.8);

  doc.setFontSize(7.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('TERMS & CONDITIONS', m + innerPad, fContentY + 17.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.7);
  doc.setTextColor(71, 85, 105);
  const termsText = settings.terms || 'Goods once sold will not be taken back without manufacturing defect.';
  const termLines = doc.splitTextToSize(termsText, 114);
  doc.text(termLines.slice(0, 6), m + innerPad, fContentY + 21.5);

  // Signature box (right)
  const sigW = 60;
  const sigH = 30;
  const sigX = m + contentW - innerPad - sigW;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.rect(sigX, fContentY - 1, sigW, sigH);
  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${settings.shopName || 'SmartTech Mobile Store'}`, sigX + sigW / 2, fContentY + 4.2, { align: 'center' });
  doc.setDrawColor(203, 213, 225);
  doc.line(sigX + 8, fContentY + sigH - 8, sigX + sigW - 8, fContentY + sigH - 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorised Signatory', sigX + sigW / 2, fContentY + sigH - 3.5, { align: 'center' });

  // Quiet bottom declaration
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('This is a computer-generated GST Tax Invoice.', pageW / 2, pageH - m - 3, { align: 'center' });

  return doc;
}

export function downloadInvoicePDF(params) {
  const doc = buildInvoicePDFDoc(params);
  const safeName = params.invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}.pdf`);
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates standalone self-contained A4 HTML for reliable iframe printing.
 */
export function buildPrintableInvoiceHTML({ invoice, customer, settings, totals, paidAmount = 0, balanceAmount = 0 }) {
  const posLabel = getStateName(invoice.placeOfSupplyStateCode || customer?.stateCode || settings.stateCode);
  const itemRowsHtml = totals.items
    .map((item, idx) => {
      const imeiHtml =
        item.imeis && item.imeis.length > 0
          ? `<div class="imei">IMEI: ${esc(item.imeis.join(', '))}</div>`
          : '';
      const gstCell = totals.isInterState
        ? `<div class="muted">IGST ${item.igstRate}%</div><div>${esc(formatINR(item.igst, true))}</div>`
        : `<div class="muted">C${item.cgstRate}% + S${item.sgstRate}%</div><div>${esc(formatINR(item.cgst + item.sgst, true))}</div>`;

      return `
        <tr class="${idx % 2 === 1 ? 'alt' : ''}">
          <td class="c">${idx + 1}</td>
          <td>
            <div class="bold">${esc(item.productName)}</div>
            ${item.variant ? `<div class="muted">${esc(item.variant)}</div>` : ''}
            ${imeiHtml}
          </td>
          <td class="c mono">${esc(item.hsnCode || '8517')}</td>
          <td class="c num">${item.qty}</td>
          <td class="r num">${esc(formatINR(item.unitPrice, true))}</td>
          <td class="r num muted">${item.discount > 0 ? esc(formatINR(item.discount, true)) : '-'}</td>
          <td class="r num">${esc(formatINR(item.taxableValue, true))}</td>
          <td class="r num">${gstCell}</td>
          <td class="r num bold">${esc(formatINR(item.total, true))}</td>
        </tr>`;
    })
    .join('');

  const hsnHeadHtml = totals.isInterState
    ? '<th>HSN</th><th class="r">Taxable</th><th class="r">IGST %</th><th class="r">IGST</th>'
    : '<th>HSN</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">Total Tax</th>';

  const hsnBodyHtml = totals.hsnSummary
    .map((h) =>
      totals.isInterState
        ? `<tr><td class="mono">${esc(h.hsnCode)}</td><td class="r num">${esc(formatINR(h.taxableValue, true))}</td><td class="r num">${h.gstRate}%</td><td class="r num">${esc(formatINR(h.igst, true))}</td></tr>`
        : `<tr><td class="mono">${esc(h.hsnCode)}</td><td class="r num">${esc(formatINR(h.taxableValue, true))}</td><td class="r num">${esc(formatINR(h.cgst, true))}</td><td class="r num">${esc(formatINR(h.sgst, true))}</td><td class="r num bold">${esc(formatINR(h.totalTax, true))}</td></tr>`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Invoice ${esc(invoice.invoiceNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0F172A; font-size: 11px; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { border: 1px solid #94A3B8; width: 100%; }
  .topbar { height: 5px; background: #0F172A; }
  .hdr { display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 16px; border-bottom: 1px solid #CBD5E1; gap: 16px; }
  .brand-row { display: flex; gap: 12px; align-items: flex-start; }
  .logo { width: 38px; height: 38px; border-radius: 6px; background: #1D4ED8; color: #fff; font-weight: 800; font-size: 14px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .shop-name { font-size: 16px; font-weight: 700; margin-bottom: 2px; }
  .shop-meta { font-size: 10.5px; color: #475569; }
  .inv-title { font-size: 20px; font-weight: 800; color: #1D4ED8; text-align: right; letter-spacing: -0.02em; }
  .inv-sub { font-size: 9.5px; color: #64748B; text-align: right; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
  .meta-tbl { border-collapse: collapse; margin-left: auto; font-size: 10.5px; }
  .meta-tbl td { padding: 1.5px 0 1.5px 12px; }
  .meta-tbl td:first-child { color: #64748B; }
  .meta-tbl td:last-child { font-weight: 700; text-align: right; font-family: ui-monospace, Menlo, monospace; }
  .info-grid { display: flex; background: #F8FAFC; border-bottom: 1px solid #CBD5E1; }
  .info-col { width: 50%; padding: 11px 16px; }
  .info-col:first-child { border-right: 1px solid #CBD5E1; }
  .lbl { font-size: 9px; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
  .cust-name { font-size: 13px; font-weight: 700; margin-bottom: 2px; }
  .det-tbl { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  .det-tbl td { padding: 1.5px 0; }
  .det-tbl td:first-child { color: #64748B; }
  .det-tbl td:last-child { font-weight: 600; text-align: right; }
  table.items { width: 100%; border-collapse: collapse; font-size: 10px; }
  table.items th { background: #0F172A; color: #fff; font-weight: 600; padding: 7px 6px; text-align: left; border-right: 1px solid #334155; }
  table.items th:last-child { border-right: none; }
  table.items td { padding: 7px 6px; border-bottom: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0; vertical-align: top; }
  table.items td:last-child { border-right: none; }
  table.items tr.alt td { background: #FAFCFF; }
  .c { text-align: center !important; }
  .r { text-align: right !important; }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .mono { font-family: ui-monospace, Menlo, monospace; }
  .bold { font-weight: 700; }
  .muted { color: #64748B; font-size: 9.5px; }
  .imei { font-family: ui-monospace, Menlo, monospace; font-size: 9px; color: #334155; margin-top: 2px; }
  .sum-grid { display: flex; gap: 16px; padding: 14px 16px; align-items: flex-start; }
  .sum-left { width: 58%; }
  .sum-right { width: 42%; }
  table.hsn { width: 100%; border-collapse: collapse; font-size: 9.5px; }
  table.hsn th { background: #F1F5F9; border: 1px solid #CBD5E1; padding: 4px 6px; text-align: left; font-weight: 700; color: #334155; }
  table.hsn td { border: 1px solid #E2E8F0; padding: 4px 6px; }
  .words { margin-top: 10px; background: #F8FAFC; border: 1px solid #CBD5E1; padding: 7px 10px; }
  table.totals { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  table.totals td { border: 1px solid #E2E8F0; padding: 4.5px 8px; }
  table.totals td:first-child { color: #475569; }
  table.totals td:last-child { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  table.totals tr.grand td { background: #EFF6FF; color: #1D4ED8; font-weight: 800; font-size: 12px; padding: 6.5px 8px; }
  table.totals tr.paid td:last-child { color: #15803D; }
  table.totals tr.due td:last-child { color: ${balanceAmount > 0 ? '#B91C1C' : '#0F172A'}; font-weight: 700; }
  .ftr { display: flex; justify-content: space-between; gap: 16px; padding: 14px 16px; border-top: 1px solid #CBD5E1; }
  .ftr-left { width: 64%; font-size: 10px; color: #475569; }
  .ftr-right { width: 32%; border: 1px solid #94A3B8; padding: 8px; display: flex; flex-direction: column; justify-content: space-between; min-height: 92px; text-align: center; }
  .sig-line { border-top: 1px dashed #94A3B8; padding-top: 5px; font-size: 9.5px; color: #64748B; }
  .terms { white-space: pre-line; font-size: 9.2px; margin: 3px 0 0; line-height: 1.45; }
  .foot-note { text-align: center; font-size: 9px; color: #94A3B8; padding: 6px; border-top: 1px solid #F1F5F9; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="topbar"></div>
    <div class="hdr">
      <div class="brand-row">
        <div class="logo">ST</div>
        <div>
          <div class="shop-name">${esc(settings.shopName)}</div>
          <div class="shop-meta">
            ${esc(settings.address)}, ${esc(settings.city)}, ${esc(settings.state)} - ${esc(settings.pincode)}<br/>
            Phone: ${esc(settings.phone)} &nbsp;|&nbsp; Email: ${esc(settings.email)}<br/>
            <strong style="color:#0F172A">GSTIN: ${esc(settings.gstin)}</strong>${settings.pan ? ` &nbsp;|&nbsp; PAN: ${esc(settings.pan)}` : ''}
          </div>
        </div>
      </div>
      <div>
        <div class="inv-title">TAX INVOICE</div>
        <div class="inv-sub">Original for Recipient</div>
        <table class="meta-tbl">
          <tr><td>Invoice No.</td><td>${esc(invoice.invoiceNumber)}</td></tr>
          <tr><td>Date</td><td>${esc(formatDate(invoice.date))}</td></tr>
          <tr><td>Status</td><td>${esc(String(invoice.status).toUpperCase())}</td></tr>
        </table>
      </div>
    </div>

    <div class="info-grid">
      <div class="info-col">
        <div class="lbl">Bill To</div>
        <div class="cust-name">${esc(customer?.name || invoice.customerName || 'Walk-in Customer')}</div>
        <div class="shop-meta">
          ${esc(customer?.address ? `${customer.address}${customer.city ? `, ${customer.city}` : ''}` : 'Counter Retail Sale')}<br/>
          Phone: ${esc(customer?.phone || invoice.customerPhone || '-')}<br/>
          <strong style="color:#0F172A">GSTIN: ${esc(customer?.gstin || 'Unregistered / Consumer')}</strong>
        </div>
      </div>
      <div class="info-col">
        <div class="lbl">Supply &amp; Payment Details</div>
        <table class="det-tbl">
          <tr><td>Place of Supply</td><td>${esc(posLabel)}</td></tr>
          <tr><td>Tax Regime</td><td>${totals.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}</td></tr>
          <tr><td>Payment Mode</td><td>${esc(invoice.paymentMode || 'UPI')}</td></tr>
          <tr><td>Financial Year</td><td>${esc(settings.financialYear || '2026-27')}</td></tr>
        </table>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th style="width:4%" class="c">#</th>
          <th style="width:32%">Description &amp; IMEI / Serial</th>
          <th style="width:7%" class="c">HSN</th>
          <th style="width:5%" class="c">Qty</th>
          <th style="width:11%" class="r">Rate</th>
          <th style="width:8%" class="r">Disc.</th>
          <th style="width:11%" class="r">Taxable</th>
          <th style="width:11%" class="r">GST</th>
          <th style="width:11%" class="r">Amount</th>
        </tr>
      </thead>
      <tbody>${itemRowsHtml}</tbody>
    </table>

    <div class="sum-grid">
      <div class="sum-left">
        <div class="lbl">HSN / SAC Tax Summary</div>
        <table class="hsn">
          <thead><tr>${hsnHeadHtml}</tr></thead>
          <tbody>${hsnBodyHtml}</tbody>
        </table>
        <div class="words">
          <div class="lbl" style="margin-bottom:2px">Amount in Words</div>
          <div class="bold" style="font-size:10.5px">${esc(numberToWordsINR(totals.grandTotal))}</div>
        </div>
      </div>
      <div class="sum-right">
        <table class="totals">
          <tr><td>Sub Total</td><td>${esc(formatINR(totals.subTotal, true))}</td></tr>
          ${totals.discountTotal > 0 ? `<tr><td>Total Discount</td><td>- ${esc(formatINR(totals.discountTotal, true))}</td></tr>` : ''}
          <tr><td>Taxable Amount</td><td>${esc(formatINR(totals.taxableTotal, true))}</td></tr>
          ${totals.isInterState
            ? `<tr><td>IGST</td><td>${esc(formatINR(totals.igstTotal, true))}</td></tr>`
            : `<tr><td>CGST</td><td>${esc(formatINR(totals.cgstTotal, true))}</td></tr><tr><td>SGST</td><td>${esc(formatINR(totals.sgstTotal, true))}</td></tr>`}
          <tr><td>Round Off</td><td>${esc(formatINR(totals.roundOff, true))}</td></tr>
          <tr class="grand"><td>Grand Total</td><td>${esc(formatINR(totals.grandTotal, true))}</td></tr>
          <tr class="paid"><td>Amount Paid</td><td>${esc(formatINR(paidAmount, true))}</td></tr>
          <tr class="due"><td>Balance Due</td><td>${esc(formatINR(balanceAmount, true))}</td></tr>
        </table>
      </div>
    </div>

    <div class="ftr">
      <div class="ftr-left">
        <div class="lbl">Bank &amp; UPI Details</div>
        <div>Bank: <strong>${esc(settings.bankName)}</strong></div>
        <div class="mono">A/c: ${esc(settings.accountNumber)} &nbsp;|&nbsp; IFSC: ${esc(settings.ifscCode)}</div>
        <div>UPI ID: <span class="mono">${esc(settings.upiId || 'smarttech.jaipur@icici')}</span></div>
        <div class="lbl" style="margin-top:10px">Terms &amp; Conditions</div>
        <p class="terms">${esc(settings.terms)}</p>
      </div>
      <div class="ftr-right">
        <div class="bold" style="font-size:10px">For ${esc(settings.shopName)}</div>
        <div class="sig-line">Authorised Signatory</div>
      </div>
    </div>

    <div class="foot-note">This is a computer-generated GST Tax Invoice.</div>
  </div>
</body>
</html>`;
}

/**
 * Prints the A4 invoice via a hidden iframe and reliably settles once printing
 * finishes, is saved as PDF, is cancelled, or falls back to direct PDF download.
 */
export function printInvoiceDocument(params) {
  return new Promise((resolve) => {
    const safeFallbackDownload = () => {
      try {
        downloadInvoicePDF(params);
      } catch {
        // ignore download errors so UI never locks in a printing state
      }
    };

    let html = '';
    try {
      html = buildPrintableInvoiceHTML(params);
    } catch {
      safeFallbackDownload();
      resolve({ ok: false, blocked: true });
      return;
    }

    const existing = document.getElementById('smarttech-print-iframe');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'smarttech-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');

    let dialogOpened = false;
    let printTriggered = false;
    let settled = false;
    let loadFailSafeTimer = null;
    let triggerPrintTimer = null;
    let fallbackTimer = null;
    let focusResetTimer = null;
    let removeTimer = null;

    const removeIframeSoon = (delayMs = 1000) => {
      clearTimeout(removeTimer);
      removeTimer = setTimeout(() => {
        try {
          if (iframe.parentNode) iframe.remove();
        } catch {
          // ignore
        }
      }, delayMs);
    };

    const cleanupListeners = () => {
      clearTimeout(loadFailSafeTimer);
      clearTimeout(triggerPrintTimer);
      clearTimeout(fallbackTimer);
      clearTimeout(focusResetTimer);
      window.removeEventListener('afterprint', onHostAfterPrint);
      window.removeEventListener('focus', onWindowFocus);
    };

    const finish = (ok, blocked = false, removeDelayMs = 1500) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      removeIframeSoon(removeDelayMs);
      resolve({ ok, blocked });
    };

    function onHostAfterPrint() {
      dialogOpened = true;
      finish(true, false, 1000);
    }

    function onWindowFocus() {
      clearTimeout(focusResetTimer);
      focusResetTimer = setTimeout(() => {
        if (dialogOpened) {
          finish(true, false, 5000);
        }
      }, 250);
    }

    iframe.onerror = () => {
      if (settled) return;
      safeFallbackDownload();
      finish(false, true, 1000);
    };

    iframe.onload = () => {
      if (printTriggered || settled) return;
      printTriggered = true;
      clearTimeout(loadFailSafeTimer);

      // Defer one tick outside onload so Chromium commits iframe layout and
      // never stalls synchronous onload print calls.
      triggerPrintTimer = setTimeout(() => {
        if (settled) return;
        try {
          const win = iframe.contentWindow;
          if (!win) {
            safeFallbackDownload();
            finish(false, true, 1000);
            return;
          }

          win.addEventListener('beforeprint', () => {
            dialogOpened = true;
          });
          win.addEventListener('afterprint', () => {
            dialogOpened = true;
            finish(true, false, 1000);
          });
          window.addEventListener('afterprint', onHostAfterPrint);
          window.addEventListener('focus', onWindowFocus);

          const startedAt = Date.now();
          win.focus();
          win.print();
          const elapsed = Date.now() - startedAt;

          if (settled) return;

          // If win.print() blocked until the user closed/saved the dialog,
          // resolve promptly even if the browser skipped firing afterprint.
          if (elapsed >= 250) {
            finish(true, false, 1500);
            return;
          }

          if (dialogOpened) {
            win.addEventListener('afterprint', () => removeIframeSoon(1000), { once: true });
            finish(true, false, 60000);
            return;
          }

          // Otherwise wait briefly for beforeprint / afterprint:
          // in sandboxed iframes without allow-modals, win.print() is swallowed silently.
          fallbackTimer = setTimeout(() => {
            if (settled) return;
            if (!dialogOpened) {
              safeFallbackDownload();
              finish(false, true, 1000);
            } else {
              // Non-blocking print dialog opened; keep iframe alive briefly for print job
              // while unlocking the toolbar button state.
              win.addEventListener('afterprint', () => removeIframeSoon(1000), { once: true });
              finish(true, false, 60000);
            }
          }, 450);
        } catch {
          safeFallbackDownload();
          finish(false, true, 1000);
        }
      }, 30);
    };

    // Set listeners and srcdoc before appending so an initial about:blank load never races onload.
    iframe.srcdoc = html;
    document.body.appendChild(iframe);

    // Outer safety guard so the button can never stay stuck if onload fails to fire.
    loadFailSafeTimer = setTimeout(() => {
      if (printTriggered || settled) return;
      safeFallbackDownload();
      finish(false, true, 1000);
    }, 2500);
  });
}
