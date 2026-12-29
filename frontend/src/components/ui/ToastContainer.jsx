import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts?.length) return null;

  return (
    <div className="no-print fixed top-4 right-4 z-[80] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const isErr = t.type === 'error';
        const isInfo = t.type === 'info';
        const borderAccent = isErr
          ? 'border-l-red-600'
          : isInfo
          ? 'border-l-[#2563EB]'
          : 'border-l-emerald-600';
        return (
          <div
            key={t.id}
            role="status"
            className={`erp-toast-enter pointer-events-auto flex items-start gap-3 bg-white border border-slate-200 border-l-4 ${borderAccent} shadow-lg shadow-slate-900/5 rounded-xl px-4 py-3 text-[13.5px] text-slate-800`}
          >
            {isErr ? (
              <AlertCircle className="w-4.5 h-4.5 text-red-600 shrink-0 mt-0.5" />
            ) : isInfo ? (
              <Info className="w-4.5 h-4.5 text-[#2563EB] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug font-medium">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="p-1 -mr-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
