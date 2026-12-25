import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ReportToolbar, dateInputClass } from '../../components/ui/ReportToolbar';
import { useLang } from '../../contexts/LangContext';
import { fetchARAgeing, type ARAgingRow } from '../../api/financials';
import { fmtQAR, todayISO } from '../../lib/format';
import { exportCsv, buildTableHTML } from '../../lib/export';
import { printDocument, fmtPrintQAR } from '../../lib/print';

export function ARAgingReport() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows] = useState<ARAgingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [asOf, setAsOf] = useState(todayISO());

  useEffect(() => {
    setLoading(true);
    fetchARAgeing(asOf)
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [asOf]);

  const headers = [ar ? 'العميل' : 'Customer', ar ? 'جاري' : 'Current', '1–30', '31–60', '61–90', ar ? '+90 يوم' : '+90 Days', ar ? 'المجموع' : 'Total Due'];

  const handleExport = () => exportCsv(
    headers,
    rows.map(r => [r.customer_name, fmtPrintQAR(r.current_amt), fmtPrintQAR(r.days_1_30), fmtPrintQAR(r.days_31_60), fmtPrintQAR(r.days_61_90), fmtPrintQAR(r.days_over_90), fmtPrintQAR(r.total_due)]),
    `ar-aging-${asOf}.csv`
  );

  const handlePrint = () => printDocument(
    buildTableHTML({
      title: ar ? 'تقادم الذمم المدينة' : 'AR Aging Report',
      subtitle: `${ar ? 'بتاريخ' : 'As of'}: ${asOf}`,
      headers,
      rows: rows.map(r => [r.customer_name, fmtPrintQAR(r.current_amt), fmtPrintQAR(r.days_1_30), fmtPrintQAR(r.days_31_60), fmtPrintQAR(r.days_61_90), fmtPrintQAR(r.days_over_90), fmtPrintQAR(r.total_due)]),
    }),
    ar ? 'تقادم الذمم المدينة' : 'AR Aging'
  );

  const totals: ARAgingRow = {
    customer_id: 'totals', customer_name: ar ? 'المجموع' : 'Total',
    current_amt: rows.reduce((s, r) => s + r.current_amt, 0),
    days_1_30:   rows.reduce((s, r) => s + r.days_1_30,   0),
    days_31_60:  rows.reduce((s, r) => s + r.days_31_60,  0),
    days_61_90:  rows.reduce((s, r) => s + r.days_61_90,  0),
    days_over_90: rows.reduce((s, r) => s + r.days_over_90, 0),
    total_due:   rows.reduce((s, r) => s + r.total_due,   0),
  };

  const AmtCell = ({ v }: { v: number }) =>
    v > 0 ? <span className="font-mono">{fmtQAR(v)}</span> : <span className="text-gray-300">—</span>;

  const cols: Column<ARAgingRow>[] = [
    { key: 'customer_name', header: ar ? 'العميل' : 'Customer', sortable: true },
    { key: 'current_amt', header: ar ? 'جاري' : 'Current',      render: r => <AmtCell v={r.current_amt} />, align: 'right' },
    { key: 'days_1_30',   header: '1–30',                        render: r => <AmtCell v={r.days_1_30} />,   align: 'right' },
    { key: 'days_31_60',  header: '31–60',                       render: r => <AmtCell v={r.days_31_60} />,  align: 'right' },
    { key: 'days_61_90',  header: '61–90',                       render: r => <AmtCell v={r.days_61_90} />,  align: 'right' },
    { key: 'days_over_90', header: ar ? '+90 يوم' : '+90 Days',  render: r => <AmtCell v={r.days_over_90} />, align: 'right' },
    {
      key: 'total_due', header: ar ? 'المجموع' : 'Total Due',
      render: r => <span className="font-mono font-bold">{fmtQAR(r.total_due)}</span>,
      align: 'right',
    },
  ];

  return (
    <Shell title={ar ? 'تقادم الذمم المدينة' : 'AR Aging'} icon={<Clock size={18} />}>
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      <ReportToolbar lang={lang} loading={loading} onExport={handleExport} onPrint={handlePrint}>
        <div>
          <label className="block text-xs text-gray-500 mb-1">{ar ? 'بتاريخ' : 'As of'}</label>
          <input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} className={dateInputClass} />
        </div>
      </ReportToolbar>

      <DataTable
        data={rows as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="customer_id"
        loading={loading}
        emptyMessage={ar ? 'لا ذمم مدينة مستحقة' : 'No outstanding receivables'}
        stickyHeader
      />

      {!loading && rows.length > 0 && (
        <div className="mt-3 border-t pt-3 grid grid-cols-7 gap-1 text-xs font-mono font-bold bg-gray-50 p-2 rounded">
          <span>{totals.customer_name}</span>
          <span className="text-right">{fmtQAR(totals.current_amt)}</span>
          <span className="text-right">{fmtQAR(totals.days_1_30)}</span>
          <span className="text-right">{fmtQAR(totals.days_31_60)}</span>
          <span className="text-right">{fmtQAR(totals.days_61_90)}</span>
          <span className="text-right">{fmtQAR(totals.days_over_90)}</span>
          <span className="text-right text-red-600">{fmtQAR(totals.total_due)}</span>
        </div>
      )}
    </Shell>
  );
}
