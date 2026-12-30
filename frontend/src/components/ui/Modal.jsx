import { X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  children,
  footer,
  printClassName = '',
  zClassName = 'z-50',
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const sizeMap = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    full: 'max-w-6xl',
  };

  return createPortal(
    <div
      className={`fixed inset-0 ${zClassName} flex items-end sm:items-center justify-center p-0 sm:p-5 bg-slate-900/55 backdrop-blur-[2px] erp-fade-in ${printClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`relative w-full ${sizeMap[size] || sizeMap.lg} max-h-[92dvh] sm:max-h-[90dvh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-clip erp-modal-enter`}
        role="dialog"
        aria-modal="true"
      >
        {(title || onClose) && (
          <div className="no-print flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-white shrink-0">
            <div className="min-w-0">
              {title && <h2 className="text-[17px] font-bold text-slate-900 leading-snug">{title}</h2>}
              {subtitle && <p className="text-[13px] text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            )}
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 sm:py-5">{children}</div>
        {footer && (
          <div className="no-print flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
