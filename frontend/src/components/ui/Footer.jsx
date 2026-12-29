import { Heart } from 'lucide-react';

/**
 * Standard attribution footer rendered across the login form and every ERP module.
 */
export function Footer({ variant = 'module', className = '' }) {
  const wrapperClass =
    variant === 'inline'
      ? `mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] text-slate-500 ${className}`.trim()
      : `w-full border-t border-slate-200/90 bg-white/95 backdrop-blur-xs px-4 sm:px-6 py-3 flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] text-slate-500 shrink-0 ${className}`.trim();

  return (
    <footer className={wrapperClass}>
      <span>Designed &amp; Developed by</span>
      <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" aria-hidden="true" />
      <a
        href="https://www.requingroup.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-slate-800 underline decoration-slate-300 underline-offset-2 hover:text-[#2563EB] hover:decoration-[#2563EB] transition-colors"
      >
        Requin Solutions Pvt. Ltd
      </a>
    </footer>
  );
}
