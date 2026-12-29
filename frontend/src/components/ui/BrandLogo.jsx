export function BrandLogo({ compact = false, inverse = false }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-8.5 h-8.5 rounded-lg bg-[#2563EB] shadow-xs shadow-blue-600/25 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <rect x="6" y="2.5" width="12" height="19" rx="2.2" />
          <line x1="10" y1="18" x2="14" y2="18" />
          <path d="M9.5 8.5l2.5 2.5 3-3.5" />
        </svg>
      </div>
      {!compact && (
        <span className={`font-bold text-[15.5px] tracking-tight truncate ${inverse ? 'text-white' : 'text-[#0F172A]'}`}>
          SmartTech ERP
        </span>
      )}
    </div>
  );
}
