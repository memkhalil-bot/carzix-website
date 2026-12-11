import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { useLang } from '../../contexts/LangContext';
import { fetchGeneralLedger, fetchChartOfAccountsOptions, type GLLine, type AccountOption } from '../../api/financials';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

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

      <div className="flex flex-wrap gap-3 mb-6">
        <div className="flex-1 min-w-48">
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'الحساب' : 'Account'}</label>
          <select value={accountId} onChange={e => setAccountId(e.target.value)}
            className="w-full border rounded px-2 py-1 text-sm">
            {accounts.map(a => (
              <option key={a.id} value={a.id}>{a.code} — {ar ? (a.name_ar || a.name) : a.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'من' : 'From'}</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)}
            className="border rounded px-2 py-1 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'إلى' : 'To'}</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)}
            className="border rounded px-2 py-1 text-sm" />
        </div>
      </div>

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as Column<Record<string, unknown>>[]}
        keyField="entry_number"
        loading={loading}
        emptyMessage={ar ? 'لا حركات للحساب المحدد في الفترة' : 'No movements for the selected account and period'}
        stickyHeader
      />
    </Shell>
  );
}
