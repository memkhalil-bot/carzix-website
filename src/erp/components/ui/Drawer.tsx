import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useLang } from '../../contexts/LangContext';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}

export function Drawer({ open, onClose, title, children, footer, width = 'w-[440px]' }: Props) {
  const { isAr } = useLang();

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />}
      <div role="dialog" aria-modal="true" aria-label={title} className={clsx(
        'fixed inset-y-0 z-50 flex flex-col bg-white text-erp-text dark:bg-gray-900 dark:text-gray-100 shadow-2xl transition-transform duration-200 max-w-full',
        width,
        isAr ? 'left-0' : 'right-0'
      )}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex-shrink-0">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h2>
          <button aria-label={isAr ? "إغلاق" : "Close"} onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {children}
        </div>
        {footer && (
          <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-700 flex gap-3 justify-end flex-shrink-0">
            {footer}
          </div>
        )}
      </div>
    </>
  );
}
