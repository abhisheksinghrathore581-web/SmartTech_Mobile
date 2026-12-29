import { X } from 'lucide-react';
import { useEffect } from 'react';

export function Modal({ open, onClose, title, subtitle, size = 'lg', children, footer, printClassName = '' }) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizeMap = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    full: 'max-w-6xl',
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-[1px] ${printClassName}`}>
      <div
        className={`relative w-full ${sizeMap[size] || sizeMap.lg} max-h-[92vh] bg-white rounded-xl border border-slate-200 shadow-xl flex flex-col overflow-hidden`}
        role="dialog"
        aria-modal="true"
      >
        {(title || onClose) && (
          <div className="no-print flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 shrink-0">
            <div className="min-w-0">
              {title && <h2 className="text-[16px] font-semibold text-slate-900 leading-snug">{title}</h2>}
              {subtitle && <p className="text-[12.5px] text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="no-print flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
