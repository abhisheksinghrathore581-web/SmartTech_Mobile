export function PageHeader({ title, subtitle, actions, tabs, activeTab, onTabChange }) {
  return (
    <div className="mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="text-[19px] font-bold text-slate-900 tracking-tight leading-tight">{title}</h1>
          {subtitle && <p className="text-[12.5px] text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>

      {tabs && tabs.length > 0 && (
        <div className="mt-3 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onTabChange?.(tab.key)}
                className={`px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1D4ED8] text-[#1D4ED8]'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {tab.label}
                {typeof tab.count === 'number' && (
                  <span className={`ml-1.5 text-[11.5px] tabular-nums ${active ? 'text-[#1D4ED8]' : 'text-slate-400'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
