import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clsx } from 'clsx';
import { useLang } from '../../contexts/LangContext';

interface Props {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  pageSize?: number;
  total?: number;
}

export function Pagination({ page, totalPages, onPage, pageSize, total }: Props) {
  const { isAr } = useLang();
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between py-3 px-1 text-sm text-gray-500 dark:text-gray-400">
      {total != null && pageSize != null ? (
        <span>
          {isAr
            ? `${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)} من ${total}`
            : `${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)} of ${total}`}
        </span>
      ) : <span />}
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
        <span className="px-2 tabular-nums">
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
    </div>
  );
}
