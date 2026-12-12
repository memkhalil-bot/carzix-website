import { useEffect, useState } from 'react';
import { LayoutList } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { ReportToolbar, dateInputClass } from '../../components/ui/ReportToolbar';
import { useLang } from '../../contexts/LangContext';
import { fetchBalanceSheet, type BalanceSheetLine } from '../../api/financials';
import { fmtQAR, todayISO } from '../../lib/format';
import { exportCsv, buildTableHTML } from '../../lib/export';
import { printDocument, fmtPrintQAR } from '../../lib/print';

export function BalanceSheet() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows] = useState<BalanceSheetLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [asOf, setAsOf] = useState(todayISO());

  useEffect(() => {
    setLoading(true);
    fetchBalanceSheet(asOf)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [asOf]);

  const totals: Record<string, number> = {};
  rows.forEach(r => { totals[r.section] = (totals[r.section] ?? 0) + r.balance; });

  const totalAssets      = totals['asset']     ?? 0;
  const totalLiabilities = totals['liability'] ?? 0;
  const totalEquity      = totals['equity']    ?? 0;
  const balanced         = Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01;

  const bsHeaders = [ar ? 'الكود' : 'Code', ar ? 'الحساب' : 'Account', ar ? 'القسم' : 'Section', ar ? 'الرصيد' : 'Balance'];

  const handleExport = () => exportCsv(
    bsHeaders,
    rows.map(r => [r.account_code, ar ? (r.account_name_ar || r.account_name) : r.account_name, r.section, fmtPrintQAR(r.balance)]),
    `balance-sheet-${asOf}.csv`
  );

  const handlePrint = () => printDocument(
    buildTableHTML({
      title: ar ? 'الميزانية العمومية' : 'Balance Sheet',
      subtitle: `${ar ? 'بتاريخ' : 'As of'}: ${asOf}`,
      headers: bsHeaders,
      rows: rows.map(r => [r.account_code, ar ? (r.account_name_ar || r.account_name) : r.account_name, r.section, fmtPrintQAR(r.balance)]),
      totalsRow: ['', ar ? 'إجمالي الأصول' : 'Total Assets', '', fmtPrintQAR(totalAssets)],
    }),
    ar ? 'الميزانية العمومية' : 'Balance Sheet'
  );

  const SectionTable = ({ section, title, positive }: { section: string; title: string; positive?: boolean }) => {
    const items = rows.filter(r => r.section === section && Math.abs(r.balance) >= 0.01);
    return (
      <div className="mb-6">
        <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-2">{title}</h3>
        {items.length ? (
          <table className="w-full text-sm">
            <tbody>
              {items.map(r => (
                <tr key={r.account_code} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="py-2 px-2 text-gray-500 font-mono text-xs w-20">{r.account_code}</td>
                  <td className="py-2 px-2">{ar ? (r.account_name_ar || r.account_name) : r.account_name}</td>
                  <td className={`py-2 px-2 text-right font-mono ${(positive ? r.balance : -r.balance) < 0 ? 'text-red-600' : ''}`}>
                    {fmtQAR(Math.abs(r.balance))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-gray-400 pl-2">{ar ? 'لا بيانات' : 'No data'}</p>
        )}
        <div className="flex justify-end mt-1 font-semibold text-sm border-t pt-1">
          <span className="font-mono">{fmtQAR(Math.abs(totals[section] ?? 0))}</span>
        </div>
      </div>
    );
  };

  return (
    <Shell title={ar ? 'الميزانية العمومية' : 'Balance Sheet'} icon={<LayoutList size={18} />}>
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      <ReportToolbar lang={lang} loading={loading} onExport={handleExport} onPrint={handlePrint}>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'بتاريخ' : 'As of'}</label>
          <input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} className={dateInputClass} />
        </div>
      </ReportToolbar>

      {loading ? (
        <div className="text-center py-16 text-gray-400">{ar ? 'جارٍ التحميل…' : 'Loading…'}</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-8 max-w-4xl">
          <div>
            <SectionTable section="asset" title={ar ? 'الأصول' : 'Assets'} positive />
          </div>
          <div>
            <SectionTable section="liability" title={ar ? 'الالتزامات' : 'Liabilities'} />
            <SectionTable section="equity" title={ar ? 'حقوق الملكية' : 'Equity'} />
            <div className={`mt-4 p-3 rounded text-sm ${balanced ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
              {ar ? 'الالتزامات + حقوق الملكية:' : 'Liabilities + Equity:'}{' '}
              <strong className="font-mono">{fmtQAR(totalLiabilities + totalEquity)}</strong>{' '}
              {balanced ? (ar ? '✓ متوازن' : '✓ Balanced') : (ar ? '✗ غير متوازن' : '✗ Out of balance')}
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
