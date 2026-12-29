import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts?.length) return null;

  return (
    <div className="no-print fixed top-4 right-4 z-[80] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const isErr = t.type === 'error';
        const isInfo = t.type === 'info';
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 bg-white border border-slate-200 shadow-lg rounded-lg px-3.5 py-3 text-[13px] text-slate-800"
          >
            {isErr ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            ) : isInfo ? (
              <Info className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
