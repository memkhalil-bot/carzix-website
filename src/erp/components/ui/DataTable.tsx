import { clsx } from 'clsx';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { useState, useEffect, useMemo, useRef } from 'react';
import { Pagination } from './Pagination';

export interface Column<T> {
  key: keyof T | string;
  header: string;
  render?: (row: T) => React.ReactNode;
  sortable?: boolean;
  /** Use 'end' for numeric/currency columns (RTL-aware). 'right'/'left' accepted for backwards compat. */
  align?: 'start' | 'end' | 'center' | 'left' | 'right';
  className?: string;
}

export interface ServerPagination {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (p: number) => void;
  onPageSizeChange?: (size: number) => void;
}

const PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 80, 100];

function colAlignClass(align?: string) {
  if (align === 'right' || align === 'end') return 'text-end';
  if (align === 'center') return 'text-center';
  return 'text-start';
}

interface Props<T> {
  data: T[];
  columns: Column<T>[];
  keyField: keyof T;
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  stickyHeader?: boolean;
  /** Enable client-side pagination. Set to a number > 0 to activate (e.g. defaultPageSize={25}). */
  defaultPageSize?: number;
  /** Page size options shown in the selector. Defaults to [5, 10, 25, 50, 80, 100]. */
  pageSizeOptions?: number[];
  /** Override for server-side pagination. When set, disables client-side paging. */
  pagination?: ServerPagination;
  /** Enable row checkboxes for multi-select. */
  selectable?: boolean;
  /** Controlled selected row keys. Use with onSelectionChange for controlled mode. */
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  /**
   * Render a bulk-action bar above the table when rows are selected.
   * Receives the current selected key set and a clearSelection function.
   */
  renderBulkActions?: (selectedKeys: Set<string>, clearSelection: () => void) => React.ReactNode;
}

export function DataTable<T extends object>({
  data,
  columns,
  keyField,
  loading,
  emptyMessage = 'No data yet',
  onRowClick,
  stickyHeader,
  defaultPageSize,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  pagination: serverPagination,
  selectable,
  selectedKeys: controlledKeys,
  onSelectionChange,
  renderBulkActions,
}: Props<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize ?? 25);
  const [internalKeys, setInternalKeys] = useState<Set<string>>(new Set());

  const isServerPaged = !!serverPagination;
  const isClientPaged = !isServerPaged && !!defaultPageSize && defaultPageSize > 0;

  // Reset to page 1 when filtered data length changes (new search results)
  const prevLenRef = useRef(data.length);
  useEffect(() => {
    if (data.length !== prevLenRef.current) {
      prevLenRef.current = data.length;
      setPage(1);
    }
  }, [data.length]);

  const selectedKeys = controlledKeys ?? internalKeys;
  const setSelectedKeys = (keys: Set<string>) => {
    if (controlledKeys === undefined) setInternalKeys(keys);
    onSelectionChange?.(keys);
  };

  const getVal = (row: T, key: string) => (row as Record<string, unknown>)[key];
  const getRowKey = (row: T) => String(getVal(row, String(keyField)));

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const sorted = useMemo(() => {
    if (!sortKey) return data;
    return [...data].sort((a, b) => {
      const av = getVal(a, sortKey) ?? '';
      const bv = getVal(b, sortKey) ?? '';
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [data, sortKey, sortDir]);

  const effectivePage = isServerPaged ? serverPagination!.page : page;
  const effectivePageSize = isServerPaged ? serverPagination!.pageSize : pageSize;
  const totalRows = isServerPaged ? serverPagination!.total : data.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / effectivePageSize));

  const displayRows = useMemo(() => {
    if (isServerPaged) return sorted;
    if (!isClientPaged) return sorted;
    const start = (page - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, page, pageSize, isServerPaged, isClientPaged]);

  const handlePage = (p: number) => {
    if (isServerPaged) serverPagination!.onPageChange(p);
    else setPage(p);
  };

  const handlePageSizeChange = (size: number) => {
    if (isServerPaged) {
      serverPagination!.onPageSizeChange?.(size);
    } else {
      setPageSize(size);
      setPage(1);
    }
  };

  // Row selection
  const toggleRow = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedKeys(next);
  };

  const pageAllSelected =
    displayRows.length > 0 && displayRows.every(r => selectedKeys.has(getRowKey(r)));
  const pageSomeSelected = !pageAllSelected && displayRows.some(r => selectedKeys.has(getRowKey(r)));

  const toggleAll = () => {
    const pageKeys = displayRows.map(r => getRowKey(r));
    if (pageAllSelected) {
      const next = new Set(selectedKeys);
      pageKeys.forEach(k => next.delete(k));
      setSelectedKeys(next);
    } else {
      const next = new Set(selectedKeys);
      pageKeys.forEach(k => next.add(k));
      setSelectedKeys(next);
    }
  };

  const clearSelection = () => setSelectedKeys(new Set());

  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = pageSomeSelected;
    }
  }, [pageSomeSelected]);

  const showBulkBar = selectable && selectedKeys.size > 0 && !!renderBulkActions;
  const showPagination = (isClientPaged || isServerPaged) && !loading;

  return (
    <div className="space-y-0">
      {showBulkBar && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-erp-primary/10 border border-erp-primary/20 rounded-t-xl text-sm">
          <span className="font-medium text-erp-primary">
            {selectedKeys.size} selected
          </span>
          <div className="h-4 w-px bg-erp-primary/30" />
          {renderBulkActions!(selectedKeys, clearSelection)}
        </div>
      )}

      <div
        className={clsx(
          'overflow-x-auto border border-erp-border dark:border-gray-700',
          showBulkBar ? 'rounded-b-xl border-t-0' : 'rounded-xl'
        )}
      >
        <table className="w-full text-sm">
          <thead
            className={clsx(
              'bg-gray-50 dark:bg-gray-800/60',
              stickyHeader && 'sticky top-0 z-10'
            )}
          >
            <tr>
              {selectable && (
                <th className="w-10 px-4 py-3">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={pageAllSelected}
                    onChange={toggleAll}
                    className="rounded border-gray-300 dark:border-gray-600 text-erp-primary focus:ring-erp-primary focus:ring-offset-0"
                  />
                </th>
              )}
              {columns.map(col => (
                <th
                  key={String(col.key)}
                  onClick={col.sortable ? () => handleSort(String(col.key)) : undefined}
                  className={clsx(
                    'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400',
                    colAlignClass(col.align),
                    col.sortable &&
                      'cursor-pointer select-none hover:text-gray-700 dark:hover:text-gray-200',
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
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-4 py-10 text-center text-gray-400"
                >
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
                    Loading…
                  </div>
                </td>
              </tr>
            ) : displayRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-4 py-10 text-center text-gray-400"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              displayRows.map(row => {
                const rowKey = getRowKey(row);
                const isSelected = selectable && selectedKeys.has(rowKey);
                return (
                  <tr
                    key={rowKey}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={clsx(
                      'transition-colors',
                      isSelected
                        ? 'bg-erp-primary/5 dark:bg-erp-primary/10'
                        : 'bg-white dark:bg-gray-900',
                      onRowClick && 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/60'
                    )}
                  >
                    {selectable && (
                      <td className="w-10 px-4 py-3" onClick={e => toggleRow(rowKey, e)}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="rounded border-gray-300 dark:border-gray-600 text-erp-primary focus:ring-erp-primary focus:ring-offset-0"
                        />
                      </td>
                    )}
                    {columns.map(col => (
                      <td
                        key={String(col.key)}
                        className={clsx(
                          'px-4 py-3 text-gray-800 dark:text-gray-200',
                          colAlignClass(col.align),
                          col.className
                        )}
                      >
                        {col.render
                          ? col.render(row)
                          : String(getVal(row, String(col.key)) ?? '—')}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showPagination && (
        <Pagination
          page={effectivePage}
          totalPages={totalPages}
          onPage={handlePage}
          pageSize={effectivePageSize}
          total={totalRows}
          pageSizeOptions={pageSizeOptions}
          onPageSizeChange={handlePageSizeChange}
        />
      )}
    </div>
  );
}
