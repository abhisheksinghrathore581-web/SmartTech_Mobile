import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, CheckCircle2, Pencil, X, ZoomIn, ZoomOut, RotateCcw, Info } from 'lucide-react';
import { formatDate, formatINR, getStateName, numberToWordsINR } from '../../utils/format';
import { downloadInvoicePDF, printInvoiceDocument } from '../../utils/pdfInvoice';

/**
 * Crisp, commercial-grade A4 Indian GST Tax Invoice layout matching TallyPrime / Zoho Books
 * and synced identically with the vector PDF and Print A4 output.
 */
export function InvoiceSheet({ invoice, customer, settings, totals, paidAmount = 0, balanceAmount = 0 }) {
  const posLabel = getStateName(invoice.placeOfSupplyStateCode || customer?.stateCode || settings.stateCode);

  return (
    <div className="print-invoice-sheet bg-white border border-slate-300 shadow-sm text-slate-900 w-full max-w-[860px] mx-auto overflow-hidden">
      {/* Top Navy Bar */}
      <div className="h-[5px] bg-[#0F172A]" />

      {/* Letterhead */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 px-5 sm:px-7 py-5 border-b border-slate-300">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-md bg-[#1D4ED8] text-white font-extrabold text-[15px] flex items-center justify-center shrink-0 tracking-tight">
            ST
          </div>
          <div className="min-w-0">
            <div className="text-[17px] font-bold text-slate-900 leading-tight">{settings.shopName}</div>
            <div className="text-[11.5px] text-slate-600 mt-1 leading-relaxed">
              {settings.address}, {settings.city}, {settings.state} - {settings.pincode}
              <br />
              Phone: {settings.phone} <span className="text-slate-300 mx-1">|</span> Email: {settings.email}
              <br />
              <span className="font-semibold text-slate-900 font-mono">GSTIN: {settings.gstin}</span>
              {settings.pan && (
                <span className="ml-2.5 text-slate-600 font-mono">PAN: {settings.pan}</span>
              )}
            </div>
          </div>
        </div>

        <div className="sm:text-right shrink-0">
          <div className="text-[21px] font-extrabold tracking-tight text-[#1D4ED8] leading-none">
            TAX INVOICE
          </div>
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase mt-1">
            Original for Recipient
          </div>
          <table className="sm:ml-auto mt-2.5 text-[11.5px] border-collapse">
            <tbody>
              <tr>
                <td className="pr-3 py-0.5 text-slate-500 text-left">Invoice No.</td>
                <td className="py-0.5 font-mono font-bold text-slate-900 text-right">{invoice.invoiceNumber}</td>
              </tr>
              <tr>
                <td className="pr-3 py-0.5 text-slate-500 text-left">Date</td>
                <td className="py-0.5 font-semibold text-slate-900 text-right">{formatDate(invoice.date)}</td>
              </tr>
              <tr>
                <td className="pr-3 py-0.5 text-slate-500 text-left">Status</td>
                <td className="py-0.5 font-bold uppercase text-right text-slate-800">{invoice.status}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Bill To & Supply Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 bg-slate-50/90 border-b border-slate-300">
        <div className="px-5 sm:px-7 py-3.5 sm:border-r border-b sm:border-b-0 border-slate-300">
          <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase mb-1">Bill To</div>
          <div className="text-[13.5px] font-bold text-slate-900">
            {customer?.name || invoice.customerName || 'Walk-in Customer'}
          </div>
          <div className="text-[11.5px] text-slate-600 mt-0.5 space-y-0.5">
            <div>{customer?.address ? `${customer.address}${customer.city ? `, ${customer.city}` : ''}` : 'Counter Retail Sale'}</div>
            <div>Phone: {customer?.phone || invoice.customerPhone || '-'}</div>
            <div className="font-mono text-slate-800 font-medium">
              GSTIN: {customer?.gstin || 'Unregistered / Consumer'}
            </div>
          </div>
        </div>

        <div className="px-5 sm:px-7 py-3.5">
          <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase mb-1">
            Supply &amp; Payment Details
          </div>
          <dl className="text-[11.5px] space-y-1">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Place of Supply</dt>
              <dd className="font-semibold text-slate-900 text-right">{posLabel}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Tax Regime</dt>
              <dd className="font-semibold text-slate-900 text-right">
                {totals.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Payment Mode</dt>
              <dd className="font-semibold text-slate-900 text-right">{invoice.paymentMode || 'UPI'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Financial Year</dt>
              <dd className="font-semibold text-slate-900 tabular-nums text-right">
                {settings.financialYear || '2026-27'}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Line Items Table — Clean Percentages so No Column Squishes */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-collapse text-left table-fixed">
          <thead>
            <tr className="bg-[#0F172A] text-white text-[10.5px] font-semibold">
              <th className="py-2.5 px-2 w-[4%] text-center border-r border-slate-700">#</th>
              <th className="py-2.5 px-3 w-[31%] border-r border-slate-700">Description &amp; IMEI / Serial</th>
              <th className="py-2.5 px-2 w-[7%] text-center border-r border-slate-700">HSN</th>
              <th className="py-2.5 px-2 w-[5%] text-center border-r border-slate-700">Qty</th>
              <th className="py-2.5 px-2 w-[11%] text-right border-r border-slate-700">Rate</th>
              <th className="py-2.5 px-2 w-[8%] text-right border-r border-slate-700">Disc.</th>
              <th className="py-2.5 px-2 w-[11%] text-right border-r border-slate-700">Taxable</th>
              <th className="py-2.5 px-2 w-[11%] text-right border-r border-slate-700">GST</th>
              <th className="py-2.5 px-3 w-[12%] text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-[11.5px]">
            {totals.items.map((item, idx) => (
              <tr key={`${item.productId}_${idx}`} className={idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                <td className="py-2.5 px-2 text-center text-slate-500 tabular-nums align-top border-r border-slate-200">
                  {idx + 1}
                </td>
                <td className="py-2.5 px-3 align-top border-r border-slate-200">
                  <div className="font-semibold text-slate-900 leading-snug">{item.productName}</div>
                  {item.variant && <div className="text-[10.5px] text-slate-500">{item.variant}</div>}
                  {item.imeis && item.imeis.length > 0 && (
                    <div className="text-[10px] font-mono text-slate-600 mt-1 break-words leading-snug">
                      IMEI: {item.imeis.join(', ')}
                    </div>
                  )}
                </td>
                <td className="py-2.5 px-2 text-center font-mono text-[10.5px] text-slate-600 align-top border-r border-slate-200">
                  {item.hsnCode || '8517'}
                </td>
                <td className="py-2.5 px-2 text-center tabular-nums font-medium align-top border-r border-slate-200">
                  {item.qty}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap align-top border-r border-slate-200">
                  {formatINR(item.unitPrice, true)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-500 align-top border-r border-slate-200">
                  {item.discount > 0 ? formatINR(item.discount, true) : '-'}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap align-top border-r border-slate-200">
                  {formatINR(item.taxableValue, true)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap align-top border-r border-slate-200">
                  {totals.isInterState ? (
                    <>
                      <div className="text-[10px] text-slate-500">IGST {item.igstRate}%</div>
                      <div>{formatINR(item.igst, true)}</div>
                    </>
                  ) : (
                    <>
                      <div className="text-[10px] text-slate-500">
                        C{item.cgstRate}% + S{item.sgstRate}%
                      </div>
                      <div>{formatINR(item.cgst + item.sgst, true)}</div>
                    </>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap align-top">
                  {formatINR(item.total, true)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* HSN Summary & Totals Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 px-5 sm:px-7 py-5 border-t border-slate-300 items-start">
        <div className="md:col-span-7">
          <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase mb-1.5">
            HSN / SAC Tax Summary
          </div>
          <table className="w-full border-collapse text-[11px] tabular-nums">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold">
                <th className="py-1.5 px-2.5 border border-slate-300 text-left">HSN</th>
                <th className="py-1.5 px-2.5 border border-slate-300 text-right">Taxable</th>
                {totals.isInterState ? (
                  <>
                    <th className="py-1.5 px-2.5 border border-slate-300 text-right">IGST %</th>
                    <th className="py-1.5 px-2.5 border border-slate-300 text-right">IGST</th>
                  </>
                ) : (
                  <>
                    <th className="py-1.5 px-2.5 border border-slate-300 text-right">CGST</th>
                    <th className="py-1.5 px-2.5 border border-slate-300 text-right">SGST</th>
                    <th className="py-1.5 px-2.5 border border-slate-300 text-right">Total Tax</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {totals.hsnSummary.map((h) => (
                <tr key={`${h.hsnCode}_${h.gstRate}`}>
                  <td className="py-1.5 px-2.5 border border-slate-200 font-mono">{h.hsnCode}</td>
                  <td className="py-1.5 px-2.5 border border-slate-200 text-right whitespace-nowrap">
                    {formatINR(h.taxableValue, true)}
                  </td>
                  {totals.isInterState ? (
                    <>
                      <td className="py-1.5 px-2.5 border border-slate-200 text-right">{h.gstRate}%</td>
                      <td className="py-1.5 px-2.5 border border-slate-200 text-right whitespace-nowrap">
                        {formatINR(h.igst, true)}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-1.5 px-2.5 border border-slate-200 text-right whitespace-nowrap">
                        {formatINR(h.cgst, true)}
                      </td>
                      <td className="py-1.5 px-2.5 border border-slate-200 text-right whitespace-nowrap">
                        {formatINR(h.sgst, true)}
                      </td>
                      <td className="py-1.5 px-2.5 border border-slate-200 text-right font-semibold whitespace-nowrap">
                        {formatINR(h.totalTax, true)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3.5 bg-slate-50 border border-slate-300 px-3 py-2.5">
            <div className="text-[9.5px] font-bold tracking-wider text-slate-500 uppercase">
              Amount in Words
            </div>
            <div className="text-[12px] font-bold text-slate-900 mt-0.5">
              {numberToWordsINR(totals.grandTotal)}
            </div>
          </div>
        </div>

        <div className="md:col-span-5">
          <table className="w-full border-collapse text-[12px] tabular-nums">
            <tbody>
              <tr>
                <td className="py-1.5 px-3 border border-slate-200 text-slate-600">Sub Total</td>
                <td className="py-1.5 px-3 border border-slate-200 text-right font-medium whitespace-nowrap">
                  {formatINR(totals.subTotal, true)}
                </td>
              </tr>
              {totals.discountTotal > 0 && (
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 text-slate-600">Total Discount</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right font-medium text-emerald-700 whitespace-nowrap">
                    - {formatINR(totals.discountTotal, true)}
                  </td>
                </tr>
              )}
              <tr>
                <td className="py-1.5 px-3 border border-slate-200 text-slate-600">Taxable Amount</td>
                <td className="py-1.5 px-3 border border-slate-200 text-right font-medium whitespace-nowrap">
                  {formatINR(totals.taxableTotal, true)}
                </td>
              </tr>
              {totals.isInterState ? (
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 text-slate-600">IGST</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right font-medium whitespace-nowrap">
                    {formatINR(totals.igstTotal, true)}
                  </td>
                </tr>
              ) : (
                <>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 text-slate-600">CGST</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right font-medium whitespace-nowrap">
                      {formatINR(totals.cgstTotal, true)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 text-slate-600">SGST</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right font-medium whitespace-nowrap">
                      {formatINR(totals.sgstTotal, true)}
                    </td>
                  </tr>
                </>
              )}
              <tr>
                <td className="py-1.5 px-3 border border-slate-200 text-slate-600">Round Off</td>
                <td className="py-1.5 px-3 border border-slate-200 text-right text-slate-600 whitespace-nowrap">
                  {formatINR(totals.roundOff, true)}
                </td>
              </tr>
              <tr className="bg-blue-50 text-[#1D4ED8]">
                <td className="py-2 px-3 border border-blue-200 font-bold text-[13.5px]">Grand Total</td>
                <td className="py-2 px-3 border border-blue-200 text-right font-extrabold text-[14px] whitespace-nowrap">
                  {formatINR(totals.grandTotal, true)}
                </td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 border border-slate-200 text-slate-600">Amount Paid</td>
                <td className="py-1.5 px-3 border border-slate-200 text-right font-semibold text-emerald-700 whitespace-nowrap">
                  {formatINR(paidAmount, true)}
                </td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 border border-slate-200 font-semibold text-slate-800">Balance Due</td>
                <td
                  className={`py-1.5 px-3 border border-slate-200 text-right font-bold whitespace-nowrap ${
                    balanceAmount > 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {formatINR(balanceAmount, true)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Bank Details, Terms & Authorised Signatory */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 px-5 sm:px-7 py-5 border-t border-slate-300">
        <div className="sm:col-span-8 space-y-3 text-[11px] text-slate-600">
          <div>
            <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase mb-1">
              Bank &amp; UPI Details
            </div>
            <div>
              Bank: <span className="font-semibold text-slate-900">{settings.bankName}</span>
            </div>
            <div className="font-mono text-slate-800">
              A/c No: {settings.accountNumber} <span className="text-slate-300 mx-1">|</span> IFSC: {settings.ifscCode}
            </div>
            <div>
              UPI ID: <span className="font-mono text-slate-800">{settings.upiId}</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase mb-0.5">
              Terms &amp; Conditions
            </div>
            <p className="whitespace-pre-line text-[10.5px] leading-relaxed text-slate-600">{settings.terms}</p>
          </div>
        </div>

        <div className="sm:col-span-4 border border-slate-300 p-3 flex flex-col justify-between min-h-[108px] text-center">
          <div className="text-[11px] font-bold text-slate-900">For {settings.shopName}</div>
          <div className="pt-8 border-t border-dashed border-slate-300 text-[10.5px] text-slate-500 font-medium">
            Authorised Signatory
          </div>
        </div>
      </div>

      <div className="px-5 py-2 border-t border-slate-200 bg-slate-50 text-center text-[10px] text-slate-400">
        This is a computer-generated GST Tax Invoice.
      </div>
    </div>
  );
}

export function InvoicePreviewModal({
  open,
  onClose,
  invoice,
  customer,
  settings,
  totals,
  paidAmount = 0,
  balanceAmount = 0,
  onEditDraft,
  onConfirmDraft,
}) {
  const [zoom, setZoom] = useState(100);
  const [printing, setPrinting] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) {
      setZoom(100);
      setPrinting(false);
      setNotice('');
    }
  }, [open]);

  useEffect(() => {
    setPrinting(false);
    setNotice('');
  }, [invoice?._id, invoice?.invoiceNumber]);

  if (!open || !invoice) return null;

  const handlePrint = async () => {
    if (printing) return;
    setPrinting(true);
    setNotice('');
    try {
      const res = await printInvoiceDocument({ invoice, customer, settings, totals, paidAmount, balanceAmount });
      if (res?.blocked) {
        setNotice(
          'Your preview window blocks direct print dialogs. A print-ready A4 PDF has been downloaded — open it and press Ctrl+P to print.'
        );
      }
    } finally {
      setPrinting(false);
    }
  };

  const handleDownloadPDF = () => {
    setNotice('');
    downloadInvoicePDF({ invoice, customer, settings, totals, paidAmount, balanceAmount });
  };

  return createPortal(
    <div className="print-only-container fixed inset-0 z-[70] bg-slate-900/65 flex flex-col">
      {/* Toolbar */}
      <div className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-slate-900 truncate">
              Tax Invoice · <span className="font-mono">{invoice.invoiceNumber}</span>
            </h2>
            <p className="text-[12px] text-slate-500 truncate">
              {invoice.status === 'draft'
                ? 'Draft preview — edit or confirm to lock GST invoice.'
                : 'A4 Tax Invoice preview (synced identically with Print & PDF).'}
            </p>
          </div>

          {/* Zoom Controls */}
          <div className="hidden md:flex items-center gap-1 bg-slate-100 px-1.5 py-1 rounded-md border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(60, z - 10))}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-11 text-center text-[12px] font-semibold text-slate-700 tabular-nums">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(140, z + 10))}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {zoom !== 100 && (
              <button
                type="button"
                onClick={() => setZoom(100)}
                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {invoice.status === 'draft' && onEditDraft && (
            <button
              type="button"
              onClick={onEditDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
          )}
          {invoice.status === 'draft' && onConfirmDraft && (
            <button
              type="button"
              onClick={onConfirmDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Confirm
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={printing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {printing ? 'Printing...' : 'Print A4'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            aria-label="Close invoice preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Fallback Notice if Sandbox Blocks Print Dialog */}
      {notice && (
        <div className="no-print bg-blue-50 border-b border-blue-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-[12.5px] text-blue-900 shrink-0">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#1D4ED8] shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-blue-700 hover:text-blue-900 p-1 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Zoomable A4 Paper Viewer */}
      <div className="print-scroll-body flex-1 overflow-auto p-4 sm:p-6 bg-[#CBD5E1]/70">
        <div
          className="origin-top mx-auto transition-transform duration-150"
          style={{
            transform: zoom === 100 ? 'none' : `scale(${zoom / 100})`,
            width: zoom === 100 ? '100%' : `${860}px`,
            marginBottom: zoom > 100 ? `${(zoom - 100) * 11}px` : '0px',
          }}
        >
          <InvoiceSheet
            invoice={invoice}
            customer={customer}
            settings={settings}
            totals={totals}
            paidAmount={paidAmount}
            balanceAmount={balanceAmount}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
