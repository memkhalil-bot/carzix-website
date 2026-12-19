---
name: erp-printing-reporting
description: "Load when working with financial reports, print functionality, or CSV export. Triggers: 'print', 'export', 'CSV', 'report', 'ReportToolbar', 'printDocument', 'exportCsv', 'buildTableHTML', 'fmtPrintQAR'."
metadata:
  author: carzix
  version: "1.0.0"
---

# ERP Printing and Reporting — CARZIX

## Report Files

8 financial reports in `src/erp/pages/reports/`:

| File | Report |
|------|--------|
| `ARAgingReport.tsx` | Accounts Receivable Aging |
| `APAgingReport.tsx` | Accounts Payable Aging |
| `TrialBalance.tsx` | Trial Balance |
| `GeneralLedger.tsx` | General Ledger |
| `CashFlow.tsx` | Cash Flow Statement |
| `BankReconciliation.tsx` | Bank Reconciliation |
| `ProfitLoss.tsx` | Profit & Loss Statement |
| `BalanceSheet.tsx` | Balance Sheet |

All 8 reports have print and CSV export functionality using the standard pattern below.

## Utility Libraries

### `src/erp/lib/print.ts`

```typescript
import { printDocument, fmtPrintQAR, fmtPrintDate } from '@/erp/lib/print';

// Open print dialog with formatted HTML
printDocument(html: string, title: string): void

// Format currency for print output
fmtPrintQAR(amount: number): string  // "1,234.56 QAR"

// Format date for print output
fmtPrintDate(dateStr: string): string  // "12 Dec 2026"
```

### `src/erp/lib/export.ts`

```typescript
import { exportCsv, buildTableHTML } from '@/erp/lib/export';

// Trigger browser CSV download
exportCsv(headers: string[], rows: Cell[][], filename: string): void

// Build print-ready HTML table
buildTableHTML(opts: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
  totalsRow?: (string | number | null | undefined)[];
}): string
```

## ReportToolbar Component

```typescript
import { ReportToolbar, dateInputClass } from '@/erp/components/ui/ReportToolbar';
```

```tsx
<ReportToolbar
  lang={lang}
  loading={loading}
  onPrint={handlePrint}
  onExport={handleExport}
>
  {/* Filter controls go here as children */}
  <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={dateInputClass} />
  <input type="date" value={to} onChange={e => setTo(e.target.value)} className={dateInputClass} />
</ReportToolbar>
```

## Standard Report Pattern

Every report follows this structure:

```tsx
// 1. Define CSV headers
const headers = [
  ar ? 'اسم الحساب' : 'Account Name',
  ar ? 'المدين' : 'Debit',
  ar ? 'الدائن' : 'Credit',
  ar ? 'الرصيد' : 'Balance',
];

// 2. Export handler
const handleExport = () => {
  exportCsv(
    headers,
    rows.map(r => [r.account_name, r.debit, r.credit, r.balance]),
    `trial-balance-${from}-${to}.csv`
  );
};

// 3. Print handler
const handlePrint = () => {
  printDocument(
    buildTableHTML({
      title: ar ? 'ميزان المراجعة' : 'Trial Balance',
      subtitle: `${fmtPrintDate(from)} – ${fmtPrintDate(to)}`,
      headers,
      rows: rows.map(r => [r.account_name, r.debit, r.credit, r.balance]),
      totalsRow: [ar ? 'الإجمالي' : 'Total', totalDebit, totalCredit, 0],
    }),
    ar ? 'ميزان المراجعة' : 'Trial Balance'
  );
};

// 4. Render with ReportToolbar
return (
  <div className="p-6 space-y-6">
    <ReportToolbar lang={lang} loading={loading} onPrint={handlePrint} onExport={handleExport}>
      <input type="date" value={from} className={dateInputClass} onChange={e => setFrom(e.target.value)} />
      <input type="date" value={to} className={dateInputClass} onChange={e => setTo(e.target.value)} />
    </ReportToolbar>
    
    <DataTable columns={columns} data={rows} loading={loading} />
  </div>
);
```

## CSV Naming Convention

Filenames follow the pattern: `{report-type}-{date-range}.csv`
- `ar-aging-2026-12-01.csv`
- `trial-balance-2026-01-01-2026-12-31.csv`
- `general-ledger-ACC001-2026.csv`

## Print HTML Structure

The `buildTableHTML` function generates a print-optimized HTML table with:
- Company name in header (from company settings)
- Report title and subtitle
- Formatted columns with proper alignment
- Bold totals row
- Print-safe CSS (no Tailwind, inline styles)

Do not create custom print HTML — use `buildTableHTML` for consistency.
