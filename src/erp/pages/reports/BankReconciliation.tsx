import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { useLang } from '../../contexts/LangContext';
import { fetchBankReconciliation, type BankRecLine } from '../../api/financials';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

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

      <div className="flex flex-wrap gap-3 mb-4">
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

      {!loading && (
        <div className="flex gap-6 mb-4 text-sm">
          <span className="text-green-700 font-medium">{ar ? 'إجمالي الوارد:' : 'Total Inflows:'} <span className="font-mono">{fmtQAR(totalIn)}</span></span>
          <span className="text-red-600 font-medium">{ar ? 'إجمالي الصادر:' : 'Total Outflows:'} <span className="font-mono">{fmtQAR(totalOut)}</span></span>
          <span className="font-bold">{ar ? 'الصافي:' : 'Net:'} <span className="font-mono">{fmtQAR(totalIn - totalOut)}</span></span>
        </div>
      )}

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as Column<Record<string, unknown>>[]}
        keyField="entry_number"
        loading={loading}
        emptyMessage={ar ? 'لا حركات نقدية مرحلة للفترة المحددة' : 'No posted bank/cash movements for the selected period'}
        stickyHeader
      />
    </Shell>
  );
}
