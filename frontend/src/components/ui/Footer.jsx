import { Heart } from 'lucide-react';

/**
 * Standard attribution footer rendered across the login form and every ERP module.
 */
export function Footer({ variant = 'module', className = '' }) {
  const wrapperClass =
    variant === 'inline'
      ? `mt-6 pt-5 border-t border-slate-200 flex items-center justify-center gap-1.5 text-[12.5px] text-slate-500 ${className}`.trim()
      : `w-full border-t border-slate-200 bg-white px-4 sm:px-5 py-3 flex items-center justify-center gap-1.5 text-[12.5px] text-slate-500 shrink-0 ${className}`.trim();

  return (
    <footer className={wrapperClass}>
      <span>Designed &amp; Developed by</span>
      <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" aria-hidden="true" />
      <a
        href="https://www.requingroup.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-slate-800 underline underline-offset-2 hover:text-[#1D4ED8] transition-colors"
      >
        Requin Solutions Pvt. Ltd
      </a>
    </footer>
  );
}
