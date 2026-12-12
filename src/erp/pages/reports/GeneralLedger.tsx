import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ReportToolbar, dateInputClass } from '../../components/ui/ReportToolbar';
import { useLang } from '../../contexts/LangContext';
import { fetchGeneralLedger, fetchChartOfAccountsOptions, type GLLine, type AccountOption } from '../../api/financials';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';
import { exportCsv, buildTableHTML } from '../../lib/export';
import { printDocument, fmtPrintQAR, fmtPrintDate } from '../../lib/print';

function firstOfMonth() { return todayISO().slice(0, 7) + '-01'; }

export function GeneralLedger() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountId, setAccountId] = useState('');
  const [rows, setRows]           = useState<GLLine[]>([]);
  const [loading, setLoading]     = useState(false);
  const [msg, setMsg]             = useState('');
  const [from, setFrom]           = useState(firstOfMonth());
  const [to, setTo]               = useState(todayISO());

  useEffect(() => {
    fetchChartOfAccountsOptions()
      .then(d => { setAccounts(d); if (d.length) setAccountId(d[0].id); })
      .catch(e => setMsg(e.message));
  }, []);

  useEffect(() => {
    if (!accountId) return;
    setLoading(true);
    fetchGeneralLedger(accountId, from, to)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [accountId, from, to]);

  const glHeaders = [
    ar ? 'التاريخ' : 'Date', ar ? 'القيد' : 'Entry', ar ? 'النوع' : 'Ref Type',
    ar ? 'البيان' : 'Description', ar ? 'مدين' : 'Debit', ar ? 'دائن' : 'Credit', ar ? 'الرصيد' : 'Balance',
  ];
  const selectedAccount = accounts.find(a => a.id === accountId);

  const handleExport = () => exportCsv(
    glHeaders,
    rows.map(r => [fmtPrintDate(r.entry_date), r.entry_number, r.reference_type ?? '', r.description, fmtPrintQAR(r.debit), fmtPrintQAR(r.credit), fmtPrintQAR(r.balance)]),
    `general-ledger-${accountId}-${from}-${to}.csv`
  );

  const handlePrint = () => printDocument(
    buildTableHTML({
      title: ar ? 'دفتر الأستاذ العام' : 'General Ledger',
      subtitle: selectedAccount ? `${selectedAccount.code} — ${ar ? (selectedAccount.name_ar || selectedAccount.name) : selectedAccount.name} | ${from} → ${to}` : `${from} → ${to}`,
      headers: glHeaders,
      rows: rows.map(r => [fmtPrintDate(r.entry_date), r.entry_number, r.reference_type ?? '', r.description, fmtPrintQAR(r.debit), fmtPrintQAR(r.credit), fmtPrintQAR(r.balance)]),
    }),
    ar ? 'دفتر الأستاذ العام' : 'General Ledger'
  );

  const cols: Column<GLLine>[] = [
    { key: 'entry_date',     header: ar ? 'التاريخ' : 'Date',        render: r => fmtDate(r.entry_date), sortable: true },
    { key: 'entry_number',   header: ar ? 'القيد' : 'Entry',         sortable: true },
    { key: 'reference_type', header: ar ? 'النوع' : 'Ref Type',
      render: r => <span className="text-xs capitalize text-gray-500">{r.reference_type?.replace('_', ' ')}</span> },
    { key: 'description',    header: ar ? 'البيان' : 'Description' },
    { key: 'debit',  header: ar ? 'مدين' : 'Debit',
      render: r => r.debit  > 0 ? <span className="font-mono">{fmtQAR(r.debit)}</span>  : <span className="text-gray-300">—</span>,
      align: 'right' },
    { key: 'credit', header: ar ? 'دائن' : 'Credit',
      render: r => r.credit > 0 ? <span className="font-mono">{fmtQAR(r.credit)}</span> : <span className="text-gray-300">—</span>,
      align: 'right' },
    { key: 'balance', header: ar ? 'الرصيد' : 'Balance',
      render: r => <span className={`font-mono font-semibold ${r.balance < 0 ? 'text-red-600' : ''}`}>{fmtQAR(r.balance)}</span>,
      align: 'right' },
  ];

  return (
    <Shell title={ar ? 'دفتر الأستاذ العام' : 'General Ledger'} icon={<BookOpen size={18} />}>
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      <ReportToolbar lang={lang} loading={loading} onExport={handleExport} onPrint={handlePrint}>
        <div className="flex-1 min-w-48">
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'الحساب' : 'Account'}</label>
          <select value={accountId} onChange={e => setAccountId(e.target.value)} className={`w-full ${dateInputClass}`}>
            {accounts.map(a => (
              <option key={a.id} value={a.id}>{a.code} — {ar ? (a.name_ar || a.name) : a.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'من' : 'From'}</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={dateInputClass} />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'إلى' : 'To'}</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className={dateInputClass} />
        </div>
      </ReportToolbar>

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="entry_number"
        loading={loading}
        emptyMessage={ar ? 'لا حركات للحساب المحدد في الفترة' : 'No movements for the selected account and period'}
        stickyHeader
      />
    </Shell>
  );
}
