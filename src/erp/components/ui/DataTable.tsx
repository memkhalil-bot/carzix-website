import { clsx } from 'clsx';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { useState } from 'react';

export interface Column<T> {
  key: keyof T | string;
  header: string;
  render?: (row: T) => React.ReactNode;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

interface Props<T> {
  data: T[];
  columns: Column<T>[];
  keyField: keyof T;
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  stickyHeader?: boolean;
}

export function DataTable<T extends object>({
  data, columns, keyField, loading, emptyMessage = 'No data yet',
  onRowClick, stickyHeader,
}: Props<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const getVal = (row: T, key: string) => (row as Record<string, unknown>)[key];

  const sorted = sortKey
    ? [...data].sort((a, b) => {
        const av = getVal(a, sortKey) ?? '';
        const bv = getVal(b, sortKey) ?? '';
        const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
        return sortDir === 'asc' ? cmp : -cmp;
      })
    : data;

  return (
    <div className="overflow-x-auto rounded-xl border border-erp-border dark:border-gray-700">
      <table className="w-full text-sm">
        <thead className={clsx(
          'bg-gray-50 dark:bg-gray-800/60',
          stickyHeader && 'sticky top-0 z-10'
        )}>
          <tr>
            {columns.map(col => (
              <th
                key={String(col.key)}
                onClick={col.sortable ? () => handleSort(String(col.key)) : undefined}
                className={clsx(
                  'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400',
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-start',
                  col.sortable && 'cursor-pointer select-none hover:text-gray-700 dark:hover:text-gray-200',
                  col.className
                )}
              >
                <span className="inline-flex items-center gap-1">
                  {col.header}
                  {col.sortable && sortKey === String(col.key) && (
                    sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
          {loading ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-gray-400">
                <div className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
                  Loading…
                </div>
              </td>
            </tr>
          ) : sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-gray-400">
                {emptyMessage}
              </td>
            </tr>
          ) : sorted.map(row => (
            <tr
              key={String(getVal(row, String(keyField)))}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={clsx(
                'bg-white dark:bg-gray-900 transition-colors',
                onRowClick && 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/60'
              )}
            >
              {columns.map(col => (
                <td
                  key={String(col.key)}
                  className={clsx(
                    'px-4 py-3 text-gray-800 dark:text-gray-200',
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-start',
                    col.className
                  )}
                >
                  {col.render
                    ? col.render(row)
                    : String(getVal(row, String(col.key)) ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
