const TONE_MAP = {
  // Positive
  confirmed: 'text-emerald-700',
  paid: 'text-emerald-700',
  in_stock: 'text-emerald-700',
  active: 'text-emerald-700',
  delivered: 'text-emerald-700',
  ready: 'text-emerald-700',
  replaced: 'text-emerald-700',
  // Accent / progress
  sold: 'text-[#1D4ED8]',
  repairing: 'text-[#1D4ED8]',
  in_progress: 'text-[#1D4ED8]',
  diagnosing: 'text-[#1D4ED8]',
  received: 'text-[#1D4ED8]',
  // Warning
  partial: 'text-amber-700',
  draft: 'text-slate-600',
  waiting_parts: 'text-amber-700',
  waiting_for_parts: 'text-amber-700',
  'waiting parts': 'text-amber-700',
  warranty_hold: 'text-amber-700',
  in_service: 'text-amber-700',
  low_stock: 'text-amber-700',
  // Danger
  unpaid: 'text-red-700',
  cancelled: 'text-red-700',
  damaged: 'text-red-700',
  out_of_stock: 'text-red-700',
  inactive: 'text-slate-500',
  returned: 'text-amber-700',
  returned_to_supplier: 'text-amber-700',
};

const LABEL_MAP = {
  in_stock: 'In Stock',
  warranty_hold: 'Warranty Hold',
  waiting_for_parts: 'Waiting Parts',
  in_progress: 'In Progress',
  returned_to_supplier: 'Returned to Supplier',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
};

/**
 * Clean unboxed typographic status label (no static pill enclosure, color paired with explicit text).
 */
export function StatusText({ status, label }) {
  const key = String(status || '').toLowerCase();
  const colorClass = TONE_MAP[key] || 'text-slate-700';
  const text = label || LABEL_MAP[key] || (status ? String(status).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '-');

  return <span className={`text-[12.5px] font-medium whitespace-nowrap ${colorClass}`}>{text}</span>;
}
