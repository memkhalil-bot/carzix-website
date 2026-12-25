import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clsx } from 'clsx';
import { useLang } from '../../contexts/LangContext';

interface Props {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  pageSize?: number;
  total?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (size: number) => void;
}

export function Pagination({ page, totalPages, onPage, pageSize, total, pageSizeOptions, onPageSizeChange }: Props) {
  const { isAr } = useLang();

  const showSizeSelector = pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange && pageSize;
  if (totalPages <= 1 && !showSizeSelector) return null;

  const rangeLabel = total != null && pageSize != null
    ? isAr
      ? `${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)} من ${total}`
      : `${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)} of ${total}`
    : null;

  return (
    <div className="flex items-center justify-between py-3 px-1 text-sm text-gray-500 dark:text-gray-400">
      <div className="flex items-center gap-3">
        {rangeLabel && <span className="tabular-nums">{rangeLabel}</span>}
        {showSizeSelector && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-gray-600 dark:text-gray-300">{isAr ? 'لكل صفحة' : 'per page'}</span>
            <select
              value={pageSize}
              onChange={e => onPageSizeChange!(Number(e.target.value))}
              className="text-xs rounded border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-1.5 py-0.5 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-erp-primary"
            >
              {pageSizeOptions!.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            onClick={() => onPage(page - 1)}
            disabled={page <= 1}
            className={clsx(
              'p-1.5 rounded-lg transition-colors',
              page <= 1
                ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed'
                : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300'
            )}
          >
            {isAr ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <span className="px-2 tabular-nums text-xs">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => onPage(page + 1)}
            disabled={page >= totalPages}
            className={clsx(
              'p-1.5 rounded-lg transition-colors',
              page >= totalPages
                ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed'
                : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300'
            )}
          >
            {isAr ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>
      )}
    </div>
  );
}
