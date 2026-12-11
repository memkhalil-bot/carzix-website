import { useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { fetchProfitLoss, type PLLine } from '../../api/financials';
import { fmtQAR, todayISO } from '../../lib/format';

function firstOfMonth() { return todayISO().slice(0, 7) + '-01'; }

export function ProfitLoss() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows] = useState<PLLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());

  useEffect(() => {
    setLoading(true);
    fetchProfitLoss(from, to)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [from, to]);

  const revenue   = rows.filter(r => r.section === 'revenue').reduce((s, r) => s + r.amount, 0);
  const expenses  = rows.filter(r => r.section === 'expense').reduce((s, r) => s + r.amount, 0);
  const netIncome = revenue - expenses;

  const SectionTable = ({ section, title }: { section: string; title: string }) => {
    const items = rows.filter(r => r.section === section);
    if (!items.length) return null;
    return (
      <div className="mb-6">
        <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-2">{title}</h3>
        <table className="w-full text-sm">
          <tbody>
            {items.map(r => (
              <tr key={r.account_code} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="py-2 px-2 text-gray-500 font-mono text-xs w-20">{r.account_code}</td>
                <td className="py-2 px-2">{ar ? (r.account_name_ar || r.account_name) : r.account_name}</td>
                <td className="py-2 px-2 text-right font-mono">{fmtQAR(r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <Shell title={ar ? 'بيان الربح والخسارة' : 'Profit & Loss'} icon={<TrendingUp size={18} />}>
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      <div className="flex flex-wrap gap-3 mb-6">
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

      {loading ? (
        <div className="text-center py-16 text-gray-400">{ar ? 'جارٍ التحميل…' : 'Loading…'}</div>
      ) : (
        <div className="max-w-2xl">
          <SectionTable section="revenue" title={ar ? 'الإيرادات' : 'Revenue'} />
          <SectionTable section="expense" title={ar ? 'المصروفات' : 'Expenses'} />

          <div className="mt-4 border-t-2 border-gray-900 pt-4">
            <div className="flex justify-between items-center">
              <span className="font-bold text-base">{ar ? 'صافي الربح / الخسارة' : 'Net Income / (Loss)'}</span>
              <span className={`font-mono font-bold text-base ${netIncome < 0 ? 'text-red-600' : 'text-green-600'}`}>
                {fmtQAR(netIncome)}
              </span>
            </div>
            <div className="flex justify-between text-sm text-gray-500 mt-1">
              <span>{ar ? 'إجمالي الإيرادات' : 'Total Revenue'}</span>
              <span className="font-mono">{fmtQAR(revenue)}</span>
            </div>
            <div className="flex justify-between text-sm text-gray-500 mt-1">
              <span>{ar ? 'إجمالي المصروفات' : 'Total Expenses'}</span>
              <span className="font-mono">{fmtQAR(expenses)}</span>
            </div>
          </div>

          {!rows.length && (
            <p className="text-gray-400 text-sm text-center py-8">
              {ar ? 'لا توجد حركات مرحلة للفترة المحددة' : 'No posted transactions for the selected period'}
            </p>
          )}
        </div>
      )}
    </Shell>
  );
}
