import { useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ReportToolbar, dateInputClass } from '../../components/ui/ReportToolbar';
import { useLang } from '../../contexts/LangContext';
import { fetchTrialBalance, type TrialBalanceLine } from '../../api/financials';
import { fmtQAR, todayISO } from '../../lib/format';
import { exportCsv, buildTableHTML } from '../../lib/export';
import { printDocument, fmtPrintQAR } from '../../lib/print';

function firstOfMonth() { return todayISO().slice(0, 7) + '-01'; }

export function TrialBalance() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows] = useState<TrialBalanceLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());

  const load = () => {
    setLoading(true);
    fetchTrialBalance(from, to)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [from, to]);

  const totalDebit  = rows.reduce((s, r) => s + r.total_debit,  0);
  const totalCredit = rows.reduce((s, r) => s + r.total_credit, 0);

  const headers = [
    ar ? 'الكود' : 'Code', ar ? 'الحساب' : 'Account', ar ? 'النوع' : 'Type',
    ar ? 'مدين' : 'Debit', ar ? 'دائن' : 'Credit', ar ? 'الرصيد' : 'Balance',
  ];

  const handleExport = () => exportCsv(
    headers,
    rows.map(r => [r.code, ar ? (r.name_ar || r.name) : r.name, r.account_type, fmtPrintQAR(r.total_debit), fmtPrintQAR(r.total_credit), fmtPrintQAR(r.balance)]),
    `trial-balance-${from}-${to}.csv`
  );

  const handlePrint = () => printDocument(
    buildTableHTML({
      title: ar ? 'ميزان المراجعة' : 'Trial Balance',
      subtitle: `${ar ? 'من' : 'From'}: ${from} ${ar ? 'إلى' : 'To'}: ${to}`,
      headers,
      rows: rows.map(r => [r.code, ar ? (r.name_ar || r.name) : r.name, r.account_type, fmtPrintQAR(r.total_debit), fmtPrintQAR(r.total_credit), fmtPrintQAR(r.balance)]),
      totalsRow: ['', ar ? 'المجموع' : 'Total', '', fmtPrintQAR(totalDebit), fmtPrintQAR(totalCredit), ''],
    }),
    ar ? 'ميزان المراجعة' : 'Trial Balance'
  );

  const cols: Column<TrialBalanceLine>[] = [
    { key: 'code',   header: ar ? 'الكود' : 'Code', sortable: true },
    {
      key: 'name', header: ar ? 'الحساب' : 'Account',
      render: r => ar ? (r.name_ar || r.name) : r.name,
    },
    {
      key: 'account_type', header: ar ? 'النوع' : 'Type',
      render: r => <span className="capitalize text-xs text-gray-500">{r.account_type}</span>,
    },
    {
      key: 'total_debit', header: ar ? 'مدين' : 'Debit',
      render: r => <span className="font-mono">{r.total_debit ? fmtQAR(r.total_debit) : '—'}</span>,
      align: 'right',
    },
    {
      key: 'total_credit', header: ar ? 'دائن' : 'Credit',
      render: r => <span className="font-mono">{r.total_credit ? fmtQAR(r.total_credit) : '—'}</span>,
      align: 'right',
    },
    {
      key: 'balance', header: ar ? 'الرصيد' : 'Balance',
      render: r => (
        <span className={`font-mono font-semibold ${r.balance < 0 ? 'text-red-600' : ''}`}>
          {fmtQAR(Math.abs(r.balance))} {r.balance < 0 ? '(Cr)' : ''}
        </span>
      ),
      align: 'right',
    },
  ];

  const balanced = Math.abs(totalDebit - totalCredit) < 0.01;

  return (
    <Shell title={ar ? 'ميزان المراجعة' : 'Trial Balance'} icon={<Scale size={18} />}>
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
        <div className={`mb-4 p-3 rounded text-sm font-medium ${balanced ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {ar ? 'إجمالي المدين:' : 'Total Debit:'} {fmtQAR(totalDebit)} ·{' '}
          {ar ? 'إجمالي الدائن:' : 'Total Credit:'} {fmtQAR(totalCredit)}{' '}
          {balanced ? (ar ? '✓ متوازن' : '✓ Balanced') : (ar ? '✗ غير متوازن' : '✗ Out of balance')}
        </div>
      )}

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="account_id"
        loading={loading}
        emptyMessage={ar ? 'لا بيانات للفترة المحددة' : 'No data for the selected period'}
        stickyHeader
      />
    </Shell>
  );
}
