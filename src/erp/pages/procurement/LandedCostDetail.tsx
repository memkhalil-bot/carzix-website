import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, Package, Hash, CheckCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchLandedCost, fetchLandedCostLines, applyLandedCosts } from '../../api/landed-costs';
import { fmtQAR } from '../../lib/format';

export default function LandedCostDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [lc, setLc] = useState<any>(null);
  const [lines, setLines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showApplyConfirm, setShowApplyConfirm] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([fetchLandedCost(id), fetchLandedCostLines(id)])
      .then(([lc, lines]) => { setLc(lc); setLines(lines); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleApply = async () => {
    if (!lc) return;
    setApplying(true);
    try {
      await applyLandedCosts(lc.id);
      const updated = await fetchLandedCost(lc.id);
      setLc(updated);
      setShowApplyConfirm(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setApplying(false);
    }
  };

  const lineColumns: Column<any>[] = [
    { key: 'sku', header: ar ? 'SKU' : 'SKU', render: r => r.product_variants?.sku ?? '—' },
    { key: 'product', header: ar ? 'المنتج' : 'Product', render: r => ar ? r.product_variants?.products?.name_ar || r.product_variants?.products?.name || '—' : r.product_variants?.products?.name || '—' },
    { key: 'size', header: ar ? 'الحجم' : 'Size', render: r => r.product_variants?.size ?? '—' },
    { key: 'allocated_usd', header: ar ? 'المبلغ المخصص ($)' : 'Allocated (USD)', render: r => `$${(r.allocated_usd ?? 0).toFixed(2)}`, align: 'end' as const },
    { key: 'allocated_qar', header: ar ? 'المبلغ (ر.ق)' : 'Allocated (QAR)', render: r => fmtQAR(r.allocated_qar), align: 'end' as const },
  ];

  if (loading) return (
    <Shell title={ar ? 'تفاصيل التكاليف المرحلية' : 'Landed Cost'}>
      <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" /></div>
    </Shell>
  );
  if (error || !lc) return (
    <Shell title={ar ? 'تفاصيل التكاليف المرحلية' : 'Landed Cost'}>
      <div className="p-6 text-red-600 text-sm">{error || (ar ? 'لم يتم العثور على السجل' : 'Record not found')}</div>
    </Shell>
  );

  const totalUSD = (lc.freight_amount_usd ?? 0) + (lc.customs_amount_usd ?? 0) + (lc.insurance_amount_usd ?? 0) + (lc.other_amount_usd ?? 0);

  return (
    <Shell title={lc.lc_number}>
      <div className="p-6 space-y-6 max-w-5xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/procurement/landed-costs')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <ArrowLeft size={18} className={ar ? 'rotate-180' : ''} />
            </button>
            <div>
              <h1 className="text-xl font-bold text-erp-text">{lc.lc_number}</h1>
              <div className="flex items-center gap-2 mt-1">
                <StatusPill status={lc.status} lang={lang} />
                <span className="text-xs text-erp-muted">{(lc.goods_receipts as any)?.grn_number ?? ''}</span>
              </div>
            </div>
          </div>
          {lc.status === 'draft' && hasPermission('procurement', 'edit') && (
            <button onClick={() => setShowApplyConfirm(true)} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors">
              <CheckCircle size={15} />
              {ar ? 'تطبيق التكاليف' : 'Apply Costs'}
            </button>
          )}
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'الشحن ($)' : 'Freight (USD)'} value={`$${(lc.freight_amount_usd ?? 0).toFixed(2)}`} icon={Package} />
          <StatCard title={ar ? 'الجمارك ($)' : 'Customs (USD)'} value={`$${(lc.customs_amount_usd ?? 0).toFixed(2)}`} icon={Hash} />
          <StatCard title={ar ? 'التأمين ($)' : 'Insurance (USD)'} value={`$${(lc.insurance_amount_usd ?? 0).toFixed(2)}`} icon={DollarSign} />
          <StatCard title={ar ? 'الإجمالي ($)' : 'Total (USD)'} value={`$${totalUSD.toFixed(2)}`} icon={DollarSign} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل التكلفة' : 'Cost Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'رقم GRN' : 'GRN'}</dt><dd className="text-sm font-medium">{(lc.goods_receipts as any)?.grn_number ?? '—'}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'طريقة التوزيع' : 'Method'}</dt><dd className="text-sm font-medium">{lc.allocation_method}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الحالة' : 'Status'}</dt><dd className="text-sm font-medium"><StatusPill status={lc.status} lang={lang} /></dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الشحن' : 'Freight'}</dt><dd className="text-sm font-medium">${(lc.freight_amount_usd ?? 0).toFixed(2)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الجمارك' : 'Customs'}</dt><dd className="text-sm font-medium">${(lc.customs_amount_usd ?? 0).toFixed(2)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'التأمين' : 'Insurance'}</dt><dd className="text-sm font-medium">${(lc.insurance_amount_usd ?? 0).toFixed(2)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'أخرى' : 'Other'}</dt><dd className="text-sm font-medium">${(lc.other_amount_usd ?? 0).toFixed(2)}</dd></div>
            {lc.notes && <div className="col-span-2"><dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt><dd className="text-sm">{lc.notes}</dd></div>}
          </dl>
        </div>

        {/* Lines */}
        {lines.length > 0 && (
          <div className="bg-white rounded-xl border border-erp-border p-6">
            <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'التوزيع على المنتجات' : 'Allocation Lines'}</h2>
            <DataTable columns={lineColumns} data={lines} keyField="id" loading={false} lang={lang} emptyMessage={ar ? 'لا توجد بنود' : 'No lines'} defaultPageSize={25} />
          </div>
        )}
      </div>

      <ConfirmDialog
        open={showApplyConfirm}
        title={ar ? 'تطبيق التكاليف' : 'Apply Landed Costs'}
        message={ar ? 'هل تريد تطبيق هذه التكاليف على المنتجات؟ لا يمكن التراجع.' : 'Apply these landed costs to the products? This cannot be undone.'}
        onConfirm={handleApply}
        onClose={() => setShowApplyConfirm(false)}
        loading={applying}
      />
    </Shell>
  );
}
