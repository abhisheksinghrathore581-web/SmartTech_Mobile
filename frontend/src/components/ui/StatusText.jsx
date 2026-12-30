const VARIANT_MAP = {
  // Positive / Success
  confirmed: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  completed: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  paid: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  in_stock: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  active: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  delivered: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  ready: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  replaced: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },

  // Info / In Progress
  sold: { pill: 'bg-blue-50 text-[#1D4ED8] border-blue-200/80', dot: 'bg-[#2563EB]' },
  repairing: { pill: 'bg-blue-50 text-[#1D4ED8] border-blue-200/80', dot: 'bg-[#2563EB]' },
  in_progress: { pill: 'bg-blue-50 text-[#1D4ED8] border-blue-200/80', dot: 'bg-[#2563EB]' },
  diagnosing: { pill: 'bg-sky-50 text-sky-700 border-sky-200/80', dot: 'bg-sky-500' },
  received: { pill: 'bg-blue-50 text-[#1D4ED8] border-blue-200/80', dot: 'bg-[#2563EB]' },

  // Warning
  partial: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  partially_returned: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  waiting_parts: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  waiting_for_parts: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  'waiting parts': { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  warranty_hold: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  in_service: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  low_stock: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  returned: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  returned_to_supplier: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  'refund due': { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  refund_due: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
  pending: { pill: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },

  // Neutral
  draft: { pill: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' },
  inactive: { pill: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },

  // Danger
  unpaid: { pill: 'bg-red-50 text-red-700 border-red-200/80', dot: 'bg-red-500' },
  cancelled: { pill: 'bg-red-50 text-red-700 border-red-200/80', dot: 'bg-red-500' },
  damaged: { pill: 'bg-red-50 text-red-700 border-red-200/80', dot: 'bg-red-500' },
  suspended: { pill: 'bg-red-50 text-red-700 border-red-200/80', dot: 'bg-red-500' },
  out_of_stock: { pill: 'bg-red-50 text-red-700 border-red-200/80', dot: 'bg-red-500' },
};

const LABEL_MAP = {
  in_stock: 'In Stock',
  warranty_hold: 'Warranty Hold',
  waiting_for_parts: 'Waiting Parts',
  in_progress: 'In Progress',
  in_service: 'In Service',
  partially_returned: 'Partial Return',
  returned_to_supplier: 'Returned',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
};

/**
 * Refined status badge pairing a semantic dot indicator with crisp accessible text.
 */
export function StatusText({ status, label }) {
  const key = String(status || '').toLowerCase();
  const variant = VARIANT_MAP[key] || VARIANT_MAP.draft;
  const text =
    label ||
    LABEL_MAP[key] ||
    (status ? String(status).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[12px] font-semibold whitespace-nowrap ${variant.pill}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${variant.dot}`} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
