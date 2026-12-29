export function StatCard({ label, value, subtext, onClick }) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left bg-white border border-slate-200 rounded-lg px-4 py-3.5 transition-colors ${
        onClick ? 'hover:border-slate-300 hover:bg-slate-50/40 cursor-pointer' : ''
      }`}
    >
      <div className="text-[12px] font-medium text-slate-500 truncate">{label}</div>
      <div className="mt-1.5 text-[21px] font-semibold text-slate-900 tracking-tight tabular-nums leading-tight truncate">
        {value}
      </div>
      {subtext && <div className="mt-1 text-[12px] text-slate-500 tabular-nums truncate">{subtext}</div>}
    </Wrapper>
  );
}
