import { Printer, Download } from 'lucide-react';
import type { ReactNode } from 'react';

export const dateInputClass =
  'border border-erp-border dark:border-gray-600 rounded-lg px-2.5 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary';

interface Props {
  children?: ReactNode;
  onPrint?: () => void;
  onExport?: () => void;
  loading?: boolean;
  lang?: string;
}

export function ReportToolbar({ children, onPrint, onExport, loading, lang }: Props) {
  const ar = lang === 'ar';
  return (
    <div className="flex flex-wrap items-end gap-3 mb-6 p-4 bg-white dark:bg-gray-900 border border-erp-border dark:border-gray-700 rounded-xl">
      <div className="flex-1 flex flex-wrap gap-3 min-w-0">
        {children}
      </div>
      {(onExport || onPrint) && (
        <div className="flex items-center gap-2 flex-shrink-0">
          {onExport && (
            <button
              onClick={onExport}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-erp-border dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors"
            >
              <Download size={14} />
              {ar ? 'تصدير CSV' : 'Export CSV'}
            </button>
          )}
          {onPrint && (
            <button
              onClick={onPrint}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-erp-border dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors"
            >
              <Printer size={14} />
              {ar ? 'طباعة' : 'Print'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
