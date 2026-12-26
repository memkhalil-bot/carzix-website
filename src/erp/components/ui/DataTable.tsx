import { clsx } from 'clsx';
import { ChevronUp, ChevronDown, SlidersHorizontal, Download, FileSpreadsheet } from 'lucide-react';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { useLang } from '../../contexts/LangContext';
import { Pagination } from './Pagination';
import { exportCsv } from '../../lib/export';

export interface Column<T> {
  key: keyof T | string;
  header: string;
  render?: (row: T) => React.ReactNode;
  sortable?: boolean;
  /** Use 'end' for numeric/currency columns (RTL-aware). 'right'/'left' accepted for compat. */
  align?: 'start' | 'end' | 'center' | 'left' | 'right';
  className?: string;
  /** Text/number value for CSV/XLSX export. Falls back to row[key] when omitted. */
  exportValue?: (row: T) => string | number;
  /** Whether this column can be hidden via the column visibility control. Default true. */
  hideable?: boolean;
  /** Column starts hidden in visibility control. */
  defaultHidden?: boolean;
  /** Pin this identity column at the reading-direction start. */
  pinned?: boolean;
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

/** Row actions always follow data; pin the most useful identity, not a numeric or action column. */
export function isActionColumn<T>(col: Column<T>): boolean {
  return /^(actions?|delete|remove|archive|controls?)$/i.test(String(col.key)) ||
    /^(actions?|إجراءات|الإجراءات|العمليات|عمليات)$/i.test(col.header.trim()) ||
    (String(col.key) === 'id' && !!col.render && !col.header.trim());
}
export function orderTableColumns<T>(columns: Column<T>[], hidden: Set<string>): Column<T>[] {
  const visible = columns.filter(c => !hidden.has(String(c.key)));
  const main = visible.filter(c => !isActionColumn(c));
  const actions = visible.filter(isActionColumn);
  const identities = ['product_name', 'products', 'product', 'name', 'full_name', 'customer_name', 'supplier_name', 'employee_name', 'invoice_number', 'order_number', 'quotation_number', 'sku', 'code'];
  const primary = main.find(c => c.pinned) ?? identities.map(key => main.find(c => String(c.key) === key)).find(Boolean) ?? main[0];
  return [...(primary ? [primary, ...main.filter(c => c !== primary)] : main), ...actions];
}

interface Props<T> {
  data: T[];
  columns: Column<T>[];
  keyField: keyof T;
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  stickyHeader?: boolean;
  /** Enable client-side pagination. Set to a number > 0 (e.g. defaultPageSize={25}). */
  defaultPageSize?: number;
  /** Page size options. Defaults to [5, 10, 25, 50, 80, 100]. */
  pageSizeOptions?: number[];
  /** Server-side pagination override. Disables client-side paging when set. */
  pagination?: ServerPagination;
  /** Enable row checkboxes for multi-select. */
  selectable?: boolean;
  /** Controlled selected row keys. */
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  /**
   * Render a bulk-action bar above the table when rows are selected.
   * Receives current selected key set and a clearSelection function.
   */
  renderBulkActions?: (selectedKeys: Set<string>, clearSelection: () => void) => React.ReactNode;
  /**
   * Enable column visibility toggle and CSV/XLSX export controls.
   * Value is used as the export filename (without extension).
   */
  exportFilename?: string;
  /** Show column visibility toggle even without export. */
  columnVisibility?: boolean;
  /** Language for toolbar labels ('ar' shows Arabic). */
  lang?: 'en' | 'ar';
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
  selectable = true,
  selectedKeys: controlledKeys,
  onSelectionChange,
  renderBulkActions,
  exportFilename,
  columnVisibility: showColVisibility,
  lang,
}: Props<T>) {
  const { isAr } = useLang();
  const ar = lang ? lang === 'ar' : isAr;
  const [query, setQuery] = useState('');
  const [filterKey, setFilterKey] = useState('');

  // Sorting
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize ?? 25);

  // Column visibility
  const defaultHiddenSet = useMemo(
    () => new Set(columns.filter(c => c.defaultHidden).map(c => String(c.key))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(defaultHiddenSet);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const colMenuRef = useRef<HTMLDivElement>(null);

  // Row selection
  const [internalKeys, setInternalKeys] = useState<Set<string>>(new Set());

  const isServerPaged = !!serverPagination;
  const isClientPaged = !isServerPaged && defaultPageSize !== 0;
  const hasToolbar = true;

  // Reset page when filtered data length changes
  const prevLenRef = useRef(data.length);
  useEffect(() => {
    if (data.length !== prevLenRef.current) {
      prevLenRef.current = data.length;
      setPage(1);
    }
  }, [data.length]);

  // Close col menu on outside click
  useEffect(() => {
    if (!colMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setColMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [colMenuOpen]);

  const selectedKeys = controlledKeys ?? internalKeys;
  const setSelectedKeys = useCallback(
    (keys: Set<string>) => {
      if (controlledKeys === undefined) setInternalKeys(keys);
      onSelectionChange?.(keys);
    },
    [controlledKeys, onSelectionChange]
  );

  const getVal = (row: T, key: string) => (row as Record<string, unknown>)[key];
  const getRowKey = (row: T) => String(getVal(row, String(keyField)));

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  // Search only columns shown by the table, not hidden database metadata.
  const filterColumns = columns.filter(c => c.header && !isActionColumn(c) && c.key !== 'id' && !hiddenCols.has(String(c.key)));
  const filteredData = !query.trim() ? data : data.filter(row => {
    const needle = query.trim().toLocaleLowerCase();
    return filterColumns.some(c => {
      if (filterKey && filterKey !== String(c.key)) return false;
      const value = c.exportValue ? c.exportValue(row) : getVal(row, String(c.key));
      return (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') && String(value).toLocaleLowerCase().includes(needle);
    });
  });
  const sorted = useMemo(() => {
    if (!sortKey) return filteredData;
    return [...filteredData].sort((a, b) => {
      const av = getVal(a, sortKey) ?? '';
      const bv = getVal(b, sortKey) ?? '';
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredData, sortKey, sortDir]);

  const effectivePage = isServerPaged ? serverPagination!.page : Math.min(page, Math.max(1, Math.ceil(filteredData.length / pageSize)));
  const effectivePageSize = isServerPaged ? serverPagination!.pageSize : pageSize;
  const totalRows = isServerPaged ? serverPagination!.total : filteredData.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / effectivePageSize));

  const displayRows = useMemo(() => {
    if (isServerPaged) return sorted;
    if (!isClientPaged) return sorted;
    const start = (effectivePage - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, effectivePage, pageSize, isServerPaged, isClientPaged]);

  const handlePage = (p: number) => {
    if (isServerPaged) { setSelectedKeys(new Set()); serverPagination!.onPageChange(p); }
    else setPage(p);
  };

  const handlePageSizeChange = (size: number) => {
    if (isServerPaged) { setSelectedKeys(new Set()); serverPagination!.onPageSizeChange?.(size); }
    else { setPageSize(size); setPage(1); }
  };

  // Visible columns (filtered by hiddenCols)
  const visibleColumns = useMemo(
    () => orderTableColumns(columns, hiddenCols),
    [columns, hiddenCols]
  );

  // Row selection
  const toggleRow = (key: string) => {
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
  const uniqueKeys = new Set(data.map(getRowKey));
  const canSelect = selectable && uniqueKeys.size === data.length && !uniqueKeys.has('undefined') && !uniqueKeys.has('null');
  // Do not retain selections that are no longer loaded (e.g. after a page-level filter).
  useEffect(() => {
    const next = new Set([...selectedKeys].filter(k => uniqueKeys.has(k)));
    if (next.size !== selectedKeys.size) setSelectedKeys(next);
  }, [data, selectedKeys, setSelectedKeys]);
  const changeFilter = (value: string, key: string) => { setQuery(value); setFilterKey(key); setPage(1); clearSelection(); };

  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = pageSomeSelected;
    }
  }, [pageSomeSelected]);

  // Export helpers
  const getExportRow = (row: T, cols: Column<T>[]): (string | number)[] =>
    cols.map(col =>
      col.exportValue
        ? col.exportValue(row)
        : String(getVal(row, String(col.key)) ?? '')
    );

  const exportableCols = visibleColumns.filter(c => !isActionColumn(c) && c.key !== 'id');

  const handleExportCsv = () => {
    if (!exportFilename) return;
    const headers = exportableCols.map(c => c.header);
    const rows = sorted.map(r => getExportRow(r, exportableCols));
    exportCsv(headers, rows, exportFilename);
  };

  const handleExportXlsx = () => {
    if (!exportFilename) return;
    const headers = exportableCols.map(c => c.header);
    const rows = sorted.map(r => getExportRow(r, exportableCols));
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    XLSX.writeFile(wb, `${exportFilename}.xlsx`);
  };

  const toggleColVisibility = (key: string) => {
    setHiddenCols(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const hideableColumns = columns.filter(c => c.hideable !== false && !isActionColumn(c));

  const showBulkBar = canSelect && selectedKeys.size > 0;
  const showPagination = (isClientPaged || isServerPaged) && !loading;
  const colCount = visibleColumns.length + (canSelect ? 1 : 0);
  const pinnedColumn = visibleColumns.find(c => !isActionColumn(c));
  const pinClass = (col: Column<T>, header: boolean) => col === pinnedColumn ? clsx(
    'sticky min-w-36 max-w-52 whitespace-normal break-words border-e border-erp-border dark:border-gray-700',
    canSelect ? 'start-11' : 'start-0',
    header ? 'z-30 bg-gray-50 dark:bg-gray-800' : 'z-10 bg-inherit'
  ) : 'max-w-96';
  const checkboxClass = 'sticky start-0 w-11 min-w-11 max-w-11 px-3 py-3 text-center';

  return (
    <div className="space-y-0" dir={ar ? 'rtl' : 'ltr'}>
      {/* Toolbar: column visibility + export */}
      {hasToolbar && (
        <div className={clsx(
          'flex flex-wrap items-center justify-between gap-3 px-3 py-2 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200',
          'border border-b-0 border-erp-border dark:border-gray-700',
          showBulkBar ? '' : 'rounded-t-xl'
        )}>
          <div className="flex flex-wrap items-center gap-2">
            {!isServerPaged && <><select aria-label={ar ? 'عمود البحث' : 'Search column'} value={filterKey} onChange={e => changeFilter(query, e.target.value)} className="max-w-40 rounded-lg border border-erp-border bg-white dark:bg-gray-900 text-sm px-2 py-2"><option value="">{ar ? 'كل الأعمدة' : 'All columns'}</option>{filterColumns.map(c => <option key={String(c.key)} value={String(c.key)}>{c.header}</option>)}</select><input type="search" aria-label={ar ? 'بحث في الجدول' : 'Search table'} placeholder={ar ? 'بحث في الجدول…' : 'Search table…'} value={query} onChange={e => changeFilter(e.target.value, filterKey)} className="min-w-0 w-40 rounded-lg border border-erp-border bg-white dark:bg-gray-900 text-sm px-3 py-2"/></>}
            {(showColVisibility !== false || exportFilename) && hideableColumns.length > 0 && (
              <div className="relative" ref={colMenuRef}>
                <button
                  onClick={() => setColMenuOpen(v => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg border border-erp-border dark:border-gray-700 transition-colors"
                  aria-label={ar ? 'إظهار/إخفاء الأعمدة' : 'Column visibility'}
                >
                  <SlidersHorizontal size={13} />
                  {ar ? 'الأعمدة' : 'Columns'}
                  {hiddenCols.size > 0 && (
                    <span className="ms-0.5 px-1 py-0.5 rounded bg-erp-primary text-white text-[10px] font-medium leading-none">
                      -{hiddenCols.size}
                    </span>
                  )}
                </button>
                {colMenuOpen && (
                  <div className="absolute top-full mt-1 start-0 z-20 w-48 bg-white dark:bg-gray-900 border border-erp-border dark:border-gray-700 rounded-xl shadow-lg py-1">
                    {hideableColumns.map(col => (
                      <label
                        key={String(col.key)}
                        className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={!hiddenCols.has(String(col.key))}
                          onChange={() => toggleColVisibility(String(col.key))}
                          className="rounded border-gray-300 dark:border-gray-600 text-erp-primary focus:ring-erp-primary focus:ring-offset-0"
                        />
                        {col.header}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {exportFilename && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg border border-erp-border dark:border-gray-700 transition-colors"
                aria-label={ar ? 'تصدير CSV' : 'Export CSV'}
              >
                <Download size={13} />
                CSV
              </button>
              <button
                onClick={handleExportXlsx}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg border border-erp-border dark:border-gray-700 transition-colors"
                aria-label={ar ? 'تصدير Excel' : 'Export Excel'}
              >
                <FileSpreadsheet size={13} />
                XLSX
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bulk actions bar */}
      {showBulkBar && (
        <div className={clsx(
          'flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm',
          'bg-erp-primary/10 border border-erp-primary/20',
          hasToolbar ? 'border-t-0' : 'rounded-t-xl'
        )}>
          <span className="font-medium text-erp-primary">
            {ar ? `${selectedKeys.size} محدد` : `${selectedKeys.size} selected`}
          </span>
          <div className="h-4 w-px bg-erp-primary/30" />
          {!isServerPaged && <button type="button" onClick={() => setSelectedKeys(new Set(sorted.map(getRowKey)))} className="text-erp-primary underline">{ar ? 'تحديد كل النتائج' : 'Select all results'} ({sorted.length})</button>}
          <button type="button" onClick={clearSelection} className="text-gray-700 dark:text-gray-200 underline">{ar ? 'إلغاء التحديد' : 'Clear selection'}</button>
          {renderBulkActions?.(selectedKeys, clearSelection)}
        </div>
      )}

      {/* Table */}
      <div
        tabIndex={0} role="region" aria-label={ar ? 'جدول قابل للتمرير أفقيًا' : 'Horizontally scrollable table'}
        className={clsx(
          'overflow-x-auto max-w-full min-w-0 border border-erp-border dark:border-gray-700',
          (hasToolbar || showBulkBar) ? 'border-t-0' : '',
          !hasToolbar && !showBulkBar ? 'rounded-xl' : '',
          showPagination ? 'rounded-b-none' : 'rounded-b-xl',
          hasToolbar && !showBulkBar ? '' : '',
          // Always rounded bottom corners when no toolbar above and no pagination below
          !showPagination && !hasToolbar && !showBulkBar ? 'rounded-xl' : ''
        )}
      >
        <table className="w-max min-w-full text-sm border-separate border-spacing-0">
          <thead
            className={clsx(
              'bg-gray-50 dark:bg-gray-800/60',
              stickyHeader && 'sticky top-0 z-30'
            )}
          >
            <tr>
              {canSelect && (
                <th className={clsx(checkboxClass, 'z-40 bg-gray-50 dark:bg-gray-800')}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={pageAllSelected}
                    aria-label={ar ? 'تحديد جميع صفوف الصفحة' : 'Select all rows on this page'}
                    disabled={loading || displayRows.length === 0}
                    onChange={toggleAll}
                    className="rounded border-gray-300 dark:border-gray-600 text-erp-primary focus:ring-erp-primary focus:ring-offset-0"
                  />
                </th>
              )}
              {visibleColumns.map(col => (
                <th
                  key={String(col.key)}
                  onClick={col.sortable ? () => handleSort(String(col.key)) : undefined}
                  className={clsx(
                    'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-300',
                    col.align === 'right' ? 'text-end' : 'text-center',
                    col.sortable &&
                      'cursor-pointer select-none hover:text-gray-700 dark:hover:text-gray-200',
                    col.className, pinClass(col, true)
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
                <td colSpan={colCount} className="px-4 py-10 text-center text-gray-600 dark:text-gray-300">
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
                    {ar ? 'جاري التحميل…' : 'Loading…'}
                  </div>
                </td>
              </tr>
            ) : displayRows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-10 text-center text-gray-600 dark:text-gray-300">
                  {query ? (ar ? 'لا توجد نتائج مطابقة' : 'No matching results') : emptyMessage === 'No data yet' && ar ? 'لا توجد بيانات' : emptyMessage}
                </td>
              </tr>
            ) : (
              displayRows.map(row => {
                const rowKey = getRowKey(row);
                const isSelected = canSelect && selectedKeys.has(rowKey);
                return (
                  <tr
                    key={rowKey}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={clsx(
                      'transition-colors',
                      isSelected
                        ? 'bg-slate-100 dark:bg-gray-800'
                        : 'bg-white dark:bg-gray-900',
                      onRowClick && 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800'
                    )}
                  >
                    {canSelect && (
                      <td className={clsx(checkboxClass,'z-20 bg-inherit')} onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={!!isSelected}
                          aria-label={ar ? 'تحديد الصف' : 'Select row'}
                          onChange={() => toggleRow(rowKey)}
                          className="rounded border-gray-300 dark:border-gray-600 text-erp-primary focus:ring-erp-primary focus:ring-offset-0"
                        />
                      </td>
                    )}
                    {visibleColumns.map(col => (
                      <td
                        key={String(col.key)}
                        className={clsx(
                          'px-4 py-3 text-gray-800 dark:text-gray-200',
                          colAlignClass(col.align),
                          col.className, pinClass(col, false)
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

      {/* Pagination */}
      {showPagination && (
        <div className="border border-t-0 border-erp-border dark:border-gray-700 rounded-b-xl px-1">
          <Pagination
            page={effectivePage}
            totalPages={totalPages}
            onPage={handlePage}
            pageSize={effectivePageSize}
            total={totalRows}
            pageSizeOptions={pageSizeOptions}
            onPageSizeChange={isServerPaged && !serverPagination?.onPageSizeChange ? undefined : handlePageSizeChange}
          />
        </div>
      )}
    </div>
  );
}
