import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ReportToolbar, dateInputClass } from '../../components/ui/ReportToolbar';
import { useLang } from '../../contexts/LangContext';
import { fetchBankReconciliation, type BankRecLine } from '../../api/financials';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';
import { exportCsv, buildTableHTML } from '../../lib/export';
import { printDocument, fmtPrintQAR, fmtPrintDate } from '../../lib/print';

function firstOfMonth() { return todayISO().slice(0, 7) + '-01'; }

export function BankReconciliation() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows]       = useState<BankRecLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg]         = useState('');
  const [from, setFrom]       = useState(firstOfMonth());
  const [to, setTo]           = useState(todayISO());

  useEffect(() => {
    setLoading(true);
    fetchBankReconciliation(from, to)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [from, to]);

  const totalIn  = rows.reduce((s, r) => s + r.debit,  0);
  const totalOut = rows.reduce((s, r) => s + r.credit, 0);

  const brHeaders = [
    ar ? 'التاريخ' : 'Date', ar ? 'القيد' : 'Entry', ar ? 'النوع' : 'Type',
    ar ? 'الحساب' : 'Account', ar ? 'البيان' : 'Description',
    ar ? 'وارد' : 'Debit', ar ? 'صادر' : 'Credit',
  ];

  const handleExport = () => exportCsv(
    brHeaders,
    rows.map(r => [fmtPrintDate(r.entry_date), r.entry_number, r.reference_type, `${r.account_code} — ${r.account_name}`, r.description, fmtPrintQAR(r.debit), fmtPrintQAR(r.credit)]),
    `bank-rec-${from}-${to}.csv`
  );

  const handlePrint = () => printDocument(
    buildTableHTML({
      title: ar ? 'مطابقة البنك' : 'Bank Reconciliation',
      subtitle: `${ar ? 'من' : 'From'}: ${from} ${ar ? 'إلى' : 'To'}: ${to}`,
      headers: brHeaders,
      rows: rows.map(r => [fmtPrintDate(r.entry_date), r.entry_number, r.reference_type, `${r.account_code} — ${r.account_name}`, r.description, fmtPrintQAR(r.debit), fmtPrintQAR(r.credit)]),
      totalsRow: ['', '', '', '', ar ? 'المجموع' : 'Total', fmtPrintQAR(totalIn), fmtPrintQAR(totalOut)],
    }),
    ar ? 'مطابقة البنك' : 'Bank Reconciliation'
  );

  const cols: Column<BankRecLine>[] = [
    { key: 'entry_date',     header: ar ? 'التاريخ' : 'Date',    render: r => fmtDate(r.entry_date), sortable: true },
    { key: 'entry_number',   header: ar ? 'القيد' : 'Entry',     sortable: true },
    { key: 'reference_type', header: ar ? 'النوع' : 'Type',
      render: r => <span className="text-xs capitalize text-gray-500">{r.reference_type.replace('_', ' ')}</span> },
    { key: 'account_code',   header: ar ? 'الحساب' : 'Account',
      render: r => <span className="font-mono text-xs">{r.account_code} — {r.account_name}</span> },
    { key: 'description',    header: ar ? 'البيان' : 'Description' },
    { key: 'debit',  header: ar ? 'وارد' : 'Debit',
      render: r => r.debit  > 0 ? <span className="font-mono text-green-700">{fmtQAR(r.debit)}</span>  : <span className="text-gray-300">—</span>,
      align: 'right' },
    { key: 'credit', header: ar ? 'صادر' : 'Credit',
      render: r => r.credit > 0 ? <span className="font-mono text-red-600">{fmtQAR(r.credit)}</span> : <span className="text-gray-300">—</span>,
      align: 'right' },
  ];

  return (
    <Shell title={ar ? 'مطابقة البنك' : 'Bank Reconciliation'} icon={<Landmark size={18} />}>
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      <ReportToolbar lang={lang} loading={loading} onExport={handleExport} onPrint={handlePrint}>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'من' : 'From'}</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={dateInputClass} />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'إلى' : 'To'}</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className={dateInputClass} />
        </div>
      </ReportToolbar>

      {!loading && (
        <div className="flex gap-6 mb-4 text-sm">
          <span className="text-green-700 font-medium">{ar ? 'إجمالي الوارد:' : 'Total Inflows:'} <span className="font-mono">{fmtQAR(totalIn)}</span></span>
          <span className="text-red-600 font-medium">{ar ? 'إجمالي الصادر:' : 'Total Outflows:'} <span className="font-mono">{fmtQAR(totalOut)}</span></span>
          <span className="font-bold">{ar ? 'الصافي:' : 'Net:'} <span className="font-mono">{fmtQAR(totalIn - totalOut)}</span></span>
        </div>
      )}

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="entry_number"
        loading={loading}
        emptyMessage={ar ? 'لا حركات نقدية مرحلة للفترة المحددة' : 'No posted bank/cash movements for the selected period'}
        stickyHeader
      />
    </Shell>
  );
}
