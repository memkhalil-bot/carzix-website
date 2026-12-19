---
name: enterprise-data-tables
description: "Load when working with DataTable component, table pagination, sorting, filtering, or bulk actions. Triggers: 'DataTable', 'table', 'pagination', 'filter', 'sort', 'column', 'row selection', 'bulk action', 'page size'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Enterprise Data Tables — CARZIX ERP

## DataTable Component

Located at `src/erp/components/ui/DataTable.tsx`.

**Never create ad-hoc `<table>` elements in ERP pages. Always use `DataTable`.**

## Basic Usage

```tsx
import { DataTable } from '@/erp/components/ui/DataTable';

const columns = [
  {
    key: 'invoice_number',
    header: ar ? 'رقم الفاتورة' : 'Invoice #',
    render: (row) => <span className="font-mono text-xs">{row.invoice_number}</span>,
  },
  {
    key: 'amount',
    header: ar ? 'المبلغ' : 'Amount',
    className: 'text-end',          // logical property for RTL
    render: (row) => fmtQAR(row.amount),
  },
  {
    key: 'status',
    header: ar ? 'الحالة' : 'Status',
    render: (row) => <StatusPill status={row.status} lang={lang} />,
  },
];

<DataTable
  columns={columns}
  data={invoices}
  loading={loading}
  emptyMessage={ar ? 'لا توجد فواتير' : 'No invoices found'}
/>
```

## Pagination

The `DataTable` has built-in pagination with `Pagination` component:

```tsx
<DataTable
  columns={columns}
  data={allItems}        // Pass ALL items — DataTable handles pagination client-side
  pageSize={25}          // Default items per page
  loading={loading}
/>
```

For server-side pagination (large datasets):
```tsx
<DataTable
  columns={columns}
  data={pageItems}
  loading={loading}
  pagination={{
    page: currentPage,
    pageSize: 25,
    total: totalCount,
    onPageChange: setCurrentPage,
  }}
/>
```

## Column Alignment

Use logical properties for RTL compatibility:
- Text: `className: 'text-start'` (default), `'text-end'` for numbers/currency
- Do NOT use `'text-left'` or `'text-right'` in columns

## Numeric Columns

Financial/numeric columns should:
1. Use `'text-end'` alignment (renders as right-aligned in LTR, left-aligned in RTL)
2. Format with `fmtQAR()` from `src/erp/lib/format.ts` for currency
3. Use `tabular-nums` font variant for alignment

```tsx
{
  key: 'total',
  header: ar ? 'الإجمالي' : 'Total',
  className: 'text-end tabular-nums',
  render: (row) => fmtQAR(row.total),
}
```

## Row Actions

```tsx
{
  key: 'actions',
  header: '',
  render: (row) => (
    <div className="flex items-center gap-2 justify-end">
      <button onClick={() => handleView(row)} className="p-1 hover:text-erp-primary">
        <Eye className="w-4 h-4" />
      </button>
      <button onClick={() => handleEdit(row)} className="p-1 hover:text-erp-primary">
        <Edit className="w-4 h-4" />
      </button>
    </div>
  ),
}
```

## Loading State

Pass `loading={true}` to show skeleton rows instead of empty state.

## Search Integration

```tsx
import { SearchBar } from '@/erp/components/ui/SearchBar';

const [search, setSearch] = useState('');
const filtered = useMemo(() =>
  items.filter(item => 
    item.name.toLowerCase().includes(search.toLowerCase())
  ), [items, search]);

<SearchBar
  value={search}
  onChange={setSearch}
  placeholder={ar ? 'بحث...' : 'Search...'}
/>
<DataTable columns={columns} data={filtered} loading={loading} />
```

## Planned Enhancements (do not implement without task approval)
- Advanced server-side filtering
- Bulk row selection and actions
- Column visibility controls
- Export-selected rows
- Page size selector (5/10/25/50/80/100)
