import { useMinuteRefresh } from '../../lib/useMinuteRefresh';
import { useState } from 'react';
import { Package, TrendingDown, AlertCircle, CheckCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { useLang } from '../../contexts/LangContext';
import { fetchAssets, type Asset } from '../../api/assets';
import { fmtQAR, fmtDate } from '../../lib/format';

export function AssetDashboard() {
  const { lang, isAr } = useLang();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  useMinuteRefresh(async () => {
    await fetchAssets()
      .then(data=>{setAssets(data);setMsg('');})
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  });

  const active       = assets.filter(a => a.status === 'active');
  const totalCost    = assets.reduce((s, a) => s + a.cost, 0);
  const totalBV      = assets.reduce((s, a) => s + a.book_value, 0);
  const totalAccumDep = assets.reduce((s, a) => s + a.accumulated_depreciation, 0);
  const fullyDep     = assets.filter(a => a.status === 'fully_depreciated').length;

  // Assets with book value < 10% of cost (nearing fully depreciated)
  const nearingDepreciation = assets.filter(
    a => a.status === 'active' && a.cost > 0 && a.book_value / a.cost < 0.1
  );

  const alertCols: Column<Asset>[] = [
    { key: 'asset_number', header: isAr ? 'الرقم' : '#', render: r => <span className="font-mono text-xs">{r.asset_number}</span> },
    { key: 'name',         header: isAr ? 'الأصل' : 'Asset', render: r => isAr && r.name_ar ? r.name_ar : r.name },
    { key: 'cost',         header: isAr ? 'التكلفة' : 'Cost',      className: 'text-end', render: r => fmtQAR(r.cost) },
    { key: 'book_value',   header: isAr ? 'القيمة الدفترية' : 'Book Value', className: 'text-end', render: r => fmtQAR(r.book_value) },
    { key: 'placed_in_service_date', header: isAr ? 'تاريخ الإدراج' : 'In Service', render: r => fmtDate(r.placed_in_service_date) },
  ];

  return (
    <Shell title={isAr ? 'لوحة الأصول الثابتة' : 'Fixed Assets Dashboard'}>
      <div className="p-6 space-y-6">
        <h1 className="text-2xl font-bold text-erp-text">{isAr ? 'الأصول الثابتة' : 'Fixed Assets'}</h1>

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={isAr ? 'إجمالي الأصول' : 'Total Assets'} value={loading ? '…' : active.length} icon={Package} />
          <StatCard title={isAr ? 'إجمالي التكلفة' : 'Total Cost'} value={loading ? '…' : fmtQAR(totalCost)} icon={Package} color="blue" />
          <StatCard title={isAr ? 'إجمالي القيمة الدفترية' : 'Net Book Value'} value={loading ? '…' : fmtQAR(totalBV)} icon={TrendingDown} color="green" />
          <StatCard title={isAr ? 'الإهلاك المتراكم' : 'Accumulated Depreciation'} value={loading ? '…' : fmtQAR(totalAccumDep)} icon={TrendingDown} color="orange" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <StatCard title={isAr ? 'مهلكة بالكامل' : 'Fully Depreciated'} value={loading ? '…' : fullyDep} icon={CheckCircle} color={fullyDep > 0 ? 'gray' : 'green'} />
          <StatCard title={isAr ? 'أصول تقترب نهاية العمر' : 'Nearing End of Life'} value={loading ? '…' : nearingDepreciation.length} icon={AlertCircle} color={nearingDepreciation.length > 0 ? 'red' : 'green'} />
        </div>

        {nearingDepreciation.length > 0 && (
          <div className="bg-white rounded-xl border border-erp-border">
            <div className="px-6 py-4 border-b border-erp-border">
              <h2 className="text-base font-semibold text-erp-text">{isAr ? 'أصول تقترب من نهاية العمر الإنتاجي' : 'Assets Nearing End of Useful Life'}</h2>
            </div>
            <DataTable columns={alertCols} data={nearingDepreciation} loading={loading} keyField="id" lang={lang} defaultPageSize={10}
              emptyMessage={isAr ? 'لا توجد تنبيهات' : 'No alerts'} />
          </div>
        )}
      </div>
    </Shell>
  );
}
