import { useEffect, useState } from 'react';
import { Waves } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ReportToolbar, dateInputClass } from '../../components/ui/ReportToolbar';
import { useLang } from '../../contexts/LangContext';
import { fetchCashFlow, type CashFlowLine } from '../../api/financials';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';
import { exportCsv, buildTableHTML } from '../../lib/export';
import { printDocument, fmtPrintQAR, fmtPrintDate } from '../../lib/print';

function firstOfMonth() { return todayISO().slice(0, 7) + '-01'; }

export function CashFlow() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows] = useState<CashFlowLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());

  useEffect(() => {
    setLoading(true);
    fetchCashFlow(from, to)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [from, to]);

  const totalIn  = rows.reduce((s, r) => s + r.cash_in,  0);
  const totalOut = rows.reduce((s, r) => s + r.cash_out, 0);
  const netFlow  = totalIn - totalOut;

  const cfHeaders = [
    ar ? 'التاريخ' : 'Date', ar ? 'النوع' : 'Type', ar ? 'البيان' : 'Description',
    ar ? 'وارد' : 'Cash In', ar ? 'صادر' : 'Cash Out', ar ? 'الرصيد' : 'Running Balance',
  ];

  const handleExport = () => exportCsv(
    cfHeaders,
    rows.map(r => [fmtPrintDate(r.entry_date), r.reference_type, r.description, fmtPrintQAR(r.cash_in), fmtPrintQAR(r.cash_out), fmtPrintQAR(r.running_balance)]),
    `cash-flow-${from}-${to}.csv`
  );

  const handlePrint = () => printDocument(
    buildTableHTML({
      title: ar ? 'التدفق النقدي' : 'Cash Flow',
      subtitle: `${ar ? 'من' : 'From'}: ${from} ${ar ? 'إلى' : 'To'}: ${to}`,
      headers: cfHeaders,
      rows: rows.map(r => [fmtPrintDate(r.entry_date), r.reference_type, r.description, fmtPrintQAR(r.cash_in), fmtPrintQAR(r.cash_out), fmtPrintQAR(r.running_balance)]),
      totalsRow: ['', '', ar ? 'المجموع' : 'Total', fmtPrintQAR(totalIn), fmtPrintQAR(totalOut), fmtPrintQAR(netFlow)],
    }),
    ar ? 'التدفق النقدي' : 'Cash Flow'
  );

  const cols: Column<CashFlowLine>[] = [
    { key: 'entry_date',     header: ar ? 'التاريخ' : 'Date',      render: r => fmtDate(r.entry_date), sortable: true },
    { key: 'reference_type', header: ar ? 'النوع' : 'Type',
      render: r => <span className="text-xs capitalize text-gray-500">{r.reference_type.replace('_', ' ')}</span> },
    { key: 'description',    header: ar ? 'البيان' : 'Description', render: r => <span className="text-sm">{r.description}</span> },
    { key: 'cash_in',  header: ar ? 'وارد' : 'Cash In',
      render: r => r.cash_in  > 0 ? <span className="font-mono text-green-700">{fmtQAR(r.cash_in)}</span>  : <span className="text-gray-300">—</span>,
      align: 'right' },
    { key: 'cash_out', header: ar ? 'صادر' : 'Cash Out',
      render: r => r.cash_out > 0 ? <span className="font-mono text-red-600">{fmtQAR(r.cash_out)}</span> : <span className="text-gray-300">—</span>,
      align: 'right' },
    { key: 'running_balance', header: ar ? 'الرصيد' : 'Running Balance',
      render: r => <span className={`font-mono font-semibold ${r.running_balance < 0 ? 'text-red-600' : ''}`}>{fmtQAR(r.running_balance)}</span>,
      align: 'right' },
  ];

  return (
    <Shell title={ar ? 'التدفق النقدي' : 'Cash Flow'} icon={<Waves size={18} />}>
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
          <span className="text-green-700 font-medium">{ar ? 'إجمالي الوارد:' : 'Total In:'} <span className="font-mono">{fmtQAR(totalIn)}</span></span>
          <span className="text-red-600 font-medium">{ar ? 'إجمالي الصادر:' : 'Total Out:'} <span className="font-mono">{fmtQAR(totalOut)}</span></span>
          <span className={`font-bold ${netFlow < 0 ? 'text-red-600' : 'text-green-700'}`}>
            {ar ? 'صافي:' : 'Net:'} <span className="font-mono">{fmtQAR(netFlow)}</span>
          </span>
        </div>
      )}

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="entry_date"
        loading={loading}
        emptyMessage={ar ? 'لا حركات نقدية للفترة المحددة' : 'No cash movements for the selected period'}
        stickyHeader
      />
    </Shell>
  );
}
