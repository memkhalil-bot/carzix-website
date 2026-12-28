import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, Calendar, Package, TrendingDown } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { fetchAsset, fetchDepreciationEntries, type Asset, type AssetDepreciationEntry } from '../../api/assets';
import { fmtQAR } from '../../lib/format';

export default function AssetDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;

  const [asset, setAsset] = useState<Asset | null>(null);
  const [depEntries, setDepEntries] = useState<AssetDepreciationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([fetchAsset(id), fetchDepreciationEntries(id)])
      .then(([a, entries]) => { setAsset(a); setDepEntries(entries); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const depColumns: Column<AssetDepreciationEntry>[] = [
    { key: 'period', header: ar ? 'الفترة' : 'Period', render: r => r.period },
    { key: 'depreciation_amt', header: ar ? 'قسط الإهلاك' : 'Depreciation', render: r => fmtQAR(r.depreciation_amt), align: 'end' as const },
    { key: 'cumulative_amt', header: ar ? 'مجمع الإهلاك' : 'Accumulated', render: r => fmtQAR(r.cumulative_amt), align: 'end' as const },
    { key: 'book_value_after', header: ar ? 'القيمة الدفترية' : 'Book Value', render: r => fmtQAR(r.book_value_after), align: 'end' as const },
  ];

  if (loading) return (
    <Shell title={ar ? 'تفاصيل الأصل' : 'Asset'}>
      <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" /></div>
    </Shell>
  );
  if (error || !asset) return (
    <Shell title={ar ? 'تفاصيل الأصل' : 'Asset'}>
      <div className="p-6 text-red-600 text-sm">{error || (ar ? 'لم يتم العثور على السجل' : 'Record not found')}</div>
    </Shell>
  );

  const categoryName = ar ? (asset.category?.name_ar ?? asset.category?.name) : (asset.category?.name ?? '—');

  return (
    <Shell title={asset.asset_number}>
      <div className="p-6 space-y-6 max-w-5xl">
        {/* Header */}
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/erp/assets')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ArrowLeft size={18} className={ar ? 'rotate-180' : ''} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-erp-text">{ar ? (asset.name_ar ?? asset.name) : asset.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <StatusPill status={asset.status} lang={lang} />
              <span className="text-xs text-erp-muted">{asset.asset_number}</span>
              {categoryName && <span className="text-xs text-erp-muted">· {categoryName}</span>}
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'التكلفة' : 'Cost'} value={fmtQAR(asset.cost)} icon={DollarSign} />
          <StatCard title={ar ? 'القيمة الدفترية' : 'Book Value'} value={fmtQAR(asset.book_value)} icon={TrendingDown} />
          <StatCard title={ar ? 'مجمع الإهلاك' : 'Accum. Depreciation'} value={fmtQAR(asset.accumulated_depreciation)} icon={Package} />
          <StatCard title={ar ? 'تاريخ الشراء' : 'Purchase Date'} value={asset.purchase_date} icon={Calendar} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل الأصل' : 'Asset Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الاسم' : 'Name'}</dt><dd className="text-sm font-medium">{ar ? (asset.name_ar ?? asset.name) : asset.name}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الفئة' : 'Category'}</dt><dd className="text-sm font-medium">{categoryName}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'طريقة الإهلاك' : 'Method'}</dt><dd className="text-sm font-medium">{asset.depreciation_method === 'straight_line' ? (ar ? 'القسط الثابت' : 'Straight Line') : (ar ? 'القسط المتناقص' : 'Declining Balance')}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ الشراء' : 'Purchase Date'}</dt><dd className="text-sm font-medium">{asset.purchase_date}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ التشغيل' : 'In Service'}</dt><dd className="text-sm font-medium">{asset.placed_in_service_date}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'العمر الإنتاجي' : 'Useful Life'}</dt><dd className="text-sm font-medium">{asset.useful_life_months} {ar ? 'شهر' : 'months'}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'التكلفة' : 'Cost'}</dt><dd className="text-sm font-medium">{fmtQAR(asset.cost)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'قيمة الخردة' : 'Salvage Value'}</dt><dd className="text-sm font-medium">{fmtQAR(asset.salvage_value)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'القيمة الدفترية' : 'Book Value'}</dt><dd className="text-sm font-medium">{fmtQAR(asset.book_value)}</dd></div>
            {asset.location && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الموقع' : 'Location'}</dt><dd className="text-sm font-medium">{asset.location}</dd></div>}
            {asset.serial_number && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الرقم التسلسلي' : 'Serial #'}</dt><dd className="text-sm font-medium">{asset.serial_number}</dd></div>}
            {asset.purchase_invoice_ref && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'مرجع الفاتورة' : 'Invoice Ref'}</dt><dd className="text-sm font-medium">{asset.purchase_invoice_ref}</dd></div>}
            {asset.notes && <div className="col-span-2"><dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt><dd className="text-sm">{asset.notes}</dd></div>}
          </dl>
        </div>

        {/* Depreciation Schedule */}
        {depEntries.length > 0 && (
          <div className="bg-white rounded-xl border border-erp-border p-6">
            <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'جدول الإهلاك' : 'Depreciation Schedule'}</h2>
            <DataTable columns={depColumns} data={depEntries} keyField="id" loading={false} lang={lang} emptyMessage={ar ? 'لا توجد إدخالات' : 'No entries'} defaultPageSize={25} />
          </div>
        )}
      </div>
    </Shell>
  );
}
