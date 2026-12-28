import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, Package } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchLandedCosts, createLandedCost, applyLandedCosts } from '../../api/landed-costs';
import { fetchGoodsReceipts } from '../../api/procurement';
import type { LandedCost } from '../../api/types';
import { fmtUSD, fmtDate } from '../../lib/format';

export function LandedCostList() {
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const [rows, setRows] = useState<LandedCost[]>([]);
  const [grns, setGrns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [applyTarget, setApplyTarget] = useState<LandedCost | null>(null);
  const [form, setForm] = useState({ grn_id: '', freight_usd: '0', customs_usd: '0', insurance_usd: '0', other_usd: '0', method: 'by_value', notes: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchLandedCosts(), fetchGoodsReceipts()])
      .then(([lc, grn]) => { setRows(lc); setGrns(grn); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleCreate = async () => {
    if (!form.grn_id) return;
    setSaving(true);
    try {
      await createLandedCost({ grn_id: form.grn_id, description: form.notes || '', notes: form.notes || undefined, allocation_method: form.method, freight_amount_usd: parseFloat(form.freight_usd) || 0, customs_amount_usd: parseFloat(form.customs_usd) || 0, insurance_amount_usd: parseFloat(form.insurance_usd) || 0, other_amount_usd: parseFloat(form.other_usd) || 0 });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleApply = async () => {
    if (!applyTarget) return;
    setSaving(true);
    try {
      await applyLandedCosts(applyTarget.id);
      setApplyTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const total = (f: typeof form) =>
    [f.freight_usd, f.customs_usd, f.insurance_usd, f.other_usd].reduce((s, v) => s + (parseFloat(v) || 0), 0);

  const columns: Column<LandedCost>[] = [
    { key: 'lc_number', header: 'LC #', sortable: true },
    { key: 'grn_id', header: t('procurement.grnNumber', lang), render: r => (r.goods_receipts as any)?.grn_number ?? '—' },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'allocation_method', header: lang === 'ar' ? 'طريقة التوزيع' : 'Method', render: r => r.allocation_method },
    { key: 'total_amount_usd', header: lang === 'ar' ? 'الإجمالي (USD)' : 'Total (USD)', align: 'right', render: r => fmtUSD(r.total_amount_usd) },
    { key: 'id', header: t('common.actions', lang), render: r => r.status === 'draft' && (
      <button onClick={e => { e.stopPropagation(); setApplyTarget(r); }}
        className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline">
        <Package size={12} /> {t('procurement.allocate', lang)}
      </button>
    ) },
  ];

  return (
    <Shell title={t('procurement.lc', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex items-center justify-between gap-3">
          <SearchBar value={search} onChange={setSearch} placeholder={lang === 'ar' ? 'بحث...' : 'Search...'} />
          <button onClick={() => { setForm({ grn_id: '', freight_usd: '0', customs_usd: '0', insurance_usd: '0', other_usd: '0', method: 'by_value', notes: '' }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium shrink-0">
            <Plus size={15} /> {t('procurement.addLC', lang)}
          </button>
        </div>
        <DataTable data={(search ? rows.filter(r => r.lc_number?.toLowerCase().includes(search.toLowerCase()) || r.status?.toLowerCase().includes(search.toLowerCase())) : rows) as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="landed-costs" lang={lang} onRowClick={(row: any) => navigate(`/erp/procurement/landed-costs/${row.id}`)} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('procurement.addLC', lang)}
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('procurement.grnNumber', lang)} required value={form.grn_id} onChange={e => setForm(p => ({ ...p, grn_id: e.target.value }))}>
            <option value="">—</option>
            {grns.map(g => <option key={g.id} value={g.id}>{g.grn_number} — {fmtDate(g.receipt_date)}</option>)}
          </FormField>
          <FormField as="select" label={lang === 'ar' ? 'طريقة التوزيع' : 'Allocation Method'} value={form.method} onChange={e => setForm(p => ({ ...p, method: e.target.value }))}>
            <option value="by_value">By Value</option>
            <option value="by_quantity">By Quantity</option>
            <option value="by_weight">By Weight</option>
            <option value="manual">Manual</option>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t('procurement.freight', lang)} type="number" min="0" step="0.01" value={form.freight_usd} onChange={e => setForm(p => ({ ...p, freight_usd: e.target.value }))} />
            <FormField label={t('procurement.customs', lang)} type="number" min="0" step="0.01" value={form.customs_usd} onChange={e => setForm(p => ({ ...p, customs_usd: e.target.value }))} />
            <FormField label={t('procurement.insurance', lang)} type="number" min="0" step="0.01" value={form.insurance_usd} onChange={e => setForm(p => ({ ...p, insurance_usd: e.target.value }))} />
            <FormField label={t('procurement.other', lang)} type="number" min="0" step="0.01" value={form.other_usd} onChange={e => setForm(p => ({ ...p, other_usd: e.target.value }))} />
          </div>
          <div className="text-right text-sm font-semibold text-gray-700 dark:text-gray-300">
            {lang === 'ar' ? 'الإجمالي:' : 'Total:'} {fmtUSD(total(form))}
          </div>
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!applyTarget}
        onClose={() => setApplyTarget(null)}
        onConfirm={handleApply}
        loading={saving}
        title={t('procurement.allocate', lang)}
        message={lang === 'ar'
          ? `سيتم توزيع تكاليف الشحن ${fmtUSD(applyTarget?.total_amount_usd)} على أصناف الاستلام وتحديث متوسط التكلفة.`
          : `This will allocate ${fmtUSD(applyTarget?.total_amount_usd)} across GRN items and update average costs. This cannot be undone.`}
        confirmLabel={t('procurement.allocate', lang)}
        confirmClass="bg-erp-primary hover:bg-erp-primary-hover"
      />
    </Shell>
  );
}
