const TONE_CLASSES = {
  primary: 'bg-blue-50 text-[#2563EB] border-blue-100',
  success: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  warning: 'bg-amber-50 text-amber-600 border-amber-100',
  danger: 'bg-red-50 text-red-600 border-red-100',
  info: 'bg-sky-50 text-sky-600 border-sky-100',
  neutral: 'bg-slate-100 text-slate-600 border-slate-200/70',
};

export function StatCard({
  label,
  value,
  subtext,
  icon: Icon = null,
  tone = 'primary',
  loading = false,
  onClick,
}) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group w-full text-left bg-white border border-slate-200/90 rounded-xl px-4 py-4 sm:px-5 sm:py-4.5 shadow-2xs transition-all duration-150 flex flex-col justify-between ${
        onClick
          ? 'hover:border-slate-300 hover:shadow-sm hover:-translate-y-0.5 cursor-pointer'
          : 'hover:border-slate-300/80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="text-[12.5px] font-medium text-slate-500 leading-snug">{label}</div>
        {Icon && (
          <div
            className={`w-8.5 h-8.5 rounded-lg border flex items-center justify-center shrink-0 transition-transform duration-150 ${
              TONE_CLASSES[tone] || TONE_CLASSES.primary
            } ${onClick ? 'group-hover:scale-105' : ''}`}
          >
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      {loading ? (
        <div className="mt-2.5 h-7 w-28 rounded-md bg-slate-200/70 animate-pulse" />
      ) : (
        <div className="mt-2 text-[22px] sm:text-[24px] font-bold text-slate-900 tracking-tight tabular-nums leading-tight truncate">
          {value}
        </div>
      )}
      {subtext && (
        <div className="mt-1.5 text-[12px] text-slate-500 tabular-nums truncate">
          {subtext}
        </div>
      )}
    </Wrapper>
  );
}
