import { useEffect, useState, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { fetchAssets, fetchAssetDisposals, disposeAsset, type Asset, type AssetDisposal } from '../../api/assets';
import { fmtQAR, fmtDate } from '../../lib/format';

export function AssetDisposals() {
  const { lang, isAr } = useLang();
  const [disposals, setDisposals] = useState<AssetDisposal[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ asset_id: '', disposal_date: '', proceeds: '', method: 'sale', notes: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchAssetDisposals(), fetchAssets()])
      .then(([d, a]) => { setDisposals(d); setAssets(a.filter(x => x.status === 'active')); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return disposals.filter(d => !q || d.asset?.asset_number.toLowerCase().includes(q) || d.asset?.name.toLowerCase().includes(q));
  }, [disposals, search]);

  const openCreate = () => {
    setForm({ asset_id: '', disposal_date: new Date().toISOString().split('T')[0], proceeds: '', method: 'sale', notes: '' });
    setMsg('');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.asset_id || !form.disposal_date) {
      setMsg(isAr ? 'يرجى تعبئة الحقول المطلوبة' : 'Please fill required fields');
      return;
    }
    setSaving(true);
    setMsg('');
    try {
      await disposeAsset({
        asset_id: form.asset_id,
        disposal_date: form.disposal_date,
        proceeds: parseFloat(form.proceeds) || 0,
        method: form.method,
        notes: form.notes || undefined,
      });
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const methodLabel = (m: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      sale:      { en: 'Sale',     ar: 'بيع' },
      scrap:     { en: 'Scrap',    ar: 'خردة' },
      donation:  { en: 'Donation', ar: 'تبرع' },
      write_off: { en: 'Write-Off', ar: 'شطب' },
    };
    return isAr ? (map[m]?.ar ?? m) : (map[m]?.en ?? m);
  };

  const cols: Column<AssetDisposal>[] = [
    { key: 'asset_num',   header: isAr ? 'الأصل' : 'Asset',           render: r => <span className="font-mono text-xs text-erp-muted me-2">{r.asset?.asset_number}</span> },
    { key: 'asset_name',  header: isAr ? 'الاسم' : 'Name',            render: r => isAr && r.asset?.name_ar ? r.asset.name_ar : (r.asset?.name ?? '') },
    { key: 'date',        header: isAr ? 'تاريخ الاستبعاد' : 'Disposal Date', render: r => fmtDate(r.disposal_date) },
    { key: 'method',      header: isAr ? 'الطريقة' : 'Method',        render: r => methodLabel(r.disposal_method) },
    { key: 'proceeds',    header: isAr ? 'العائد' : 'Proceeds',       className: 'text-end', render: r => fmtQAR(r.proceeds) },
    { key: 'bv',          header: isAr ? 'القيمة الدفترية' : 'Book Value', className: 'text-end', render: r => fmtQAR(r.book_value_at_disposal) },
    {
      key: 'gain_loss',
      header: isAr ? 'الربح/الخسارة' : 'Gain / Loss',
      className: 'text-end font-semibold',
      render: r => (
        <span className={r.gain_loss >= 0 ? 'text-green-700' : 'text-red-600'}>
          {r.gain_loss >= 0 ? '+' : ''}{fmtQAR(r.gain_loss)}
        </span>
      ),
    },
  ];

  return (
    <Shell title={isAr ? 'استبعاد الأصول' : 'Asset Disposals'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-erp-text">{isAr ? 'استبعاد الأصول' : 'Asset Disposals'}</h1>
          <button onClick={openCreate} className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Plus className="w-4 h-4" />
            {isAr ? 'استبعاد أصل' : 'Record Disposal'}
          </button>
        </div>

        <SearchBar value={search} onChange={setSearch} placeholder={isAr ? 'بحث...' : 'Search...'} />

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          <DataTable columns={cols} data={filtered} loading={loading} keyField="id" lang={lang} defaultPageSize={25}
            emptyMessage={isAr ? 'لا توجد استبعادات' : 'No disposals found'} />
        </div>
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={isAr ? 'تسجيل استبعاد أصل' : 'Record Asset Disposal'}>
        <div className="space-y-4">
          <FormField as="select" label={isAr ? 'الأصل' : 'Asset'} required value={form.asset_id}
            onChange={e => setForm(p => ({ ...p, asset_id: e.target.value }))}>
            <option value="">{isAr ? 'اختر الأصل...' : 'Select asset...'}</option>
            {assets.map(a => <option key={a.id} value={a.id}>{a.asset_number} — {isAr && a.name_ar ? a.name_ar : a.name}</option>)}
          </FormField>

          <FormField as="select" label={isAr ? 'طريقة الاستبعاد' : 'Disposal Method'} value={form.method}
            onChange={e => setForm(p => ({ ...p, method: e.target.value }))}>
            <option value="sale">{isAr ? 'بيع' : 'Sale'}</option>
            <option value="scrap">{isAr ? 'خردة' : 'Scrap'}</option>
            <option value="donation">{isAr ? 'تبرع' : 'Donation'}</option>
            <option value="write_off">{isAr ? 'شطب' : 'Write-Off'}</option>
          </FormField>

          <FormField as="custom" label={isAr ? 'تاريخ الاستبعاد' : 'Disposal Date'} required>
            <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.disposal_date} onChange={e => setForm(p => ({ ...p, disposal_date: e.target.value }))} />
          </FormField>

          <FormField as="custom" label={isAr ? 'العائد من البيع (QAR)' : 'Proceeds (QAR)'}>
            <input type="number" min="0" step="0.01" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm text-end" value={form.proceeds} onChange={e => setForm(p => ({ ...p, proceeds: e.target.value }))} />
          </FormField>

          <FormField as="custom" label={isAr ? 'ملاحظات' : 'Notes'}>
            <textarea className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm resize-none" rows={3} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </FormField>

          {/* Book value preview */}
          {form.asset_id && (() => {
            const a = [...assets].find(x => x.id === form.asset_id);
            if (!a) return null;
            const proceeds = parseFloat(form.proceeds) || 0;
            const gl = proceeds - a.book_value;
            return (
              <div className="bg-erp-workspace rounded-lg px-4 py-3 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-erp-muted">{isAr ? 'القيمة الدفترية الحالية' : 'Current Book Value'}</span>
                  <span className="font-medium">{fmtQAR(a.book_value)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-erp-muted">{isAr ? 'الربح / الخسارة المتوقعة' : 'Expected Gain / Loss'}</span>
                  <span className={`font-semibold ${gl >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                    {gl >= 0 ? '+' : ''}{fmtQAR(gl)}
                  </span>
                </div>
              </div>
            );
          })()}

          {msg && <div className="text-sm text-red-600">{msg}</div>}

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setDrawerOpen(false)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{isAr ? 'إلغاء' : 'Cancel'}</button>
            <button onClick={handleSave} disabled={saving} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
              {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : (isAr ? 'حفظ' : 'Save')}
            </button>
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
