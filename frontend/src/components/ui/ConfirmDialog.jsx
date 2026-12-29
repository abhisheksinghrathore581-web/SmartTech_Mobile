import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Modal } from './Modal';

export function ConfirmDialog({ confirmState, onClose }) {
  if (!confirmState) return null;

  const isDanger = confirmState.variant === 'danger';
  const isSuccess = confirmState.variant === 'success';

  return (
    <Modal
      open={Boolean(confirmState)}
      onClose={onClose}
      size="sm"
      zClassName="z-[65]"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              confirmState.onConfirm?.();
              onClose();
            }}
            className={`w-full sm:w-auto min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-white rounded-lg transition-colors cursor-pointer ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700'
                : isSuccess
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            }`}
          >
            {confirmState.confirmLabel || 'Confirm'}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`p-2.5 rounded-xl shrink-0 border ${
            isDanger
              ? 'bg-red-50 text-red-600 border-red-100'
              : isSuccess
              ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
              : 'bg-blue-50 text-[#2563EB] border-blue-100'
          }`}
        >
          {isDanger ? (
            <AlertTriangle className="w-5 h-5" />
          ) : isSuccess ? (
            <CheckCircle2 className="w-5 h-5" />
          ) : (
            <Info className="w-5 h-5" />
          )}
        </div>
        <div>
          <h3 className="text-[16px] font-bold text-slate-900 leading-snug">{confirmState.title}</h3>
          <p className="text-[13.5px] text-slate-600 mt-1.5 leading-relaxed">{confirmState.message}</p>
        </div>
      </div>
    </Modal>
  );
}
