import { useEffect, useState, useMemo } from 'react';
import { useLocation } from 'wouter';
import { Plus, Edit, Trash2, Calculator } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import {
  fetchAssets, fetchAssetCategories, createAsset, updateAsset,
  type Asset, type AssetCategory,
} from '../../api/assets';
import { fmtQAR, fmtDate } from '../../lib/format';

const emptyForm = {
  name: '', name_ar: '', category_id: '', purchase_date: '', placed_in_service_date: '',
  cost: '', salvage_value: '', useful_life_months: '', depreciation_method: 'straight_line',
  location: '', serial_number: '', purchase_invoice_ref: '', notes: '',
};

export function AssetList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [disposeTarget, setDisposeTarget] = useState<Asset | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([fetchAssets(), fetchAssetCategories()])
      .then(([a, c]) => { setAssets(a); setCategories(c); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return assets.filter(a => {
      const matchSearch = !q || a.asset_number.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || (a.name_ar?.toLowerCase().includes(q));
      const matchStatus = !statusFilter || a.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [assets, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm });
    setMsg('');
    setDrawerOpen(true);
  };

  const openEdit = (a: Asset) => {
    setEditing(a);
    setForm({
      name: a.name, name_ar: a.name_ar ?? '', category_id: a.category_id,
      purchase_date: a.purchase_date, placed_in_service_date: a.placed_in_service_date,
      cost: String(a.cost), salvage_value: String(a.salvage_value),
      useful_life_months: String(a.useful_life_months),
      depreciation_method: a.depreciation_method,
      location: a.location ?? '', serial_number: a.serial_number ?? '',
      purchase_invoice_ref: a.purchase_invoice_ref ?? '', notes: a.notes ?? '',
    });
    setMsg('');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.category_id || !form.purchase_date || !form.cost) {
      setMsg(isAr ? 'يرجى تعبئة الحقول المطلوبة' : 'Please fill required fields');
      return;
    }
    setSaving(true);
    setMsg('');
    try {
      const dm = form.depreciation_method as 'straight_line' | 'declining_balance';
      const basePayload = {
        name: form.name,
        category_id: form.category_id,
        purchase_date: form.purchase_date,
        placed_in_service_date: form.placed_in_service_date || form.purchase_date,
        cost: parseFloat(form.cost) || 0,
        salvage_value: parseFloat(form.salvage_value) || 0,
        useful_life_months: parseInt(form.useful_life_months) || 60,
        depreciation_method: dm,
        location: form.location || null,
        serial_number: form.serial_number || null,
        purchase_invoice_ref: form.purchase_invoice_ref || null,
        notes: form.notes || null,
      };
      if (editing) {
        await updateAsset(editing.id, { ...basePayload, name_ar: form.name_ar || null });
      } else {
        await createAsset({
          ...basePayload,
          name_ar: form.name_ar || undefined,
          location: form.location || undefined,
          serial_number: form.serial_number || undefined,
          purchase_invoice_ref: form.purchase_invoice_ref || undefined,
          notes: form.notes || undefined,
        });
      }
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const cols: Column<Asset>[] = [
    { key: 'asset_number', header: isAr ? 'الرقم' : '#', render: r => <span className="font-mono text-xs text-erp-muted">{r.asset_number}</span> },
    { key: 'name',   header: isAr ? 'الأصل' : 'Asset',    render: r => <span className="font-medium">{isAr && r.name_ar ? r.name_ar : r.name}</span> },
    { key: 'cat',    header: isAr ? 'الفئة' : 'Category', render: r => isAr ? (r.category?.name_ar ?? '') : (r.category?.name ?? '') },
    { key: 'cost',   header: isAr ? 'التكلفة' : 'Cost',   className: 'text-end', render: r => fmtQAR(r.cost) },
    { key: 'bv',     header: isAr ? 'القيمة الدفترية' : 'Book Value', className: 'text-end', render: r => fmtQAR(r.book_value) },
    { key: 'dep',    header: isAr ? 'الإهلاك المتراكم' : 'Accum. Dep.', className: 'text-end', render: r => fmtQAR(r.accumulated_depreciation) },
    { key: 'in_svc', header: isAr ? 'تاريخ الإدراج' : 'In Service', render: r => fmtDate(r.placed_in_service_date) },
    { key: 'status', header: isAr ? 'الحالة' : 'Status',  render: r => <StatusPill status={r.status} lang={lang} /> },
    {
      key: 'actions', header: '',
      render: r => (
        <div className="flex items-center gap-1 justify-end">
          <button onClick={() => openEdit(r)} className="p-1 text-erp-muted hover:text-erp-primary" aria-label="Edit">
            <Edit className="w-4 h-4" />
          </button>
          {r.status === 'active' && (
            <button onClick={() => setDisposeTarget(r)} className="p-1 text-erp-muted hover:text-red-600" aria-label="Dispose">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Shell title={isAr ? 'الأصول الثابتة' : 'Fixed Assets'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-erp-text">{isAr ? 'الأصول الثابتة' : 'Fixed Assets'}</h1>
          <button onClick={openCreate} className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Plus className="w-4 h-4" />
            {isAr ? 'إضافة أصل' : 'Add Asset'}
          </button>
        </div>

        <div className="flex gap-3 flex-wrap">
          <SearchBar value={search} onChange={setSearch} placeholder={isAr ? 'بحث...' : 'Search...'} />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border border-erp-border rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">{isAr ? 'جميع الحالات' : 'All Statuses'}</option>
            <option value="active">{isAr ? 'نشط' : 'Active'}</option>
            <option value="fully_depreciated">{isAr ? 'مهلك بالكامل' : 'Fully Depreciated'}</option>
            <option value="under_maintenance">{isAr ? 'تحت الصيانة' : 'Under Maintenance'}</option>
            <option value="disposed">{isAr ? 'مستبعد' : 'Disposed'}</option>
          </select>
        </div>

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          <DataTable columns={cols} data={filtered} loading={loading} keyField="id" lang={lang} defaultPageSize={25}
            emptyMessage={isAr ? 'لا توجد أصول' : 'No assets found'}
            onRowClick={(row) => navigate(`/erp/assets/list/${row.id}`)} />
        </div>
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={editing ? (isAr ? 'تعديل الأصل' : 'Edit Asset') : (isAr ? 'إضافة أصل جديد' : 'New Asset')}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'الاسم (EN)' : 'Name (EN)'} required>
              <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
            </FormField>
            <FormField as="custom" label={isAr ? 'الاسم (AR)' : 'Name (AR)'}>
              <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" dir="rtl" value={form.name_ar} onChange={e => setForm(p => ({ ...p, name_ar: e.target.value }))} />
            </FormField>
          </div>

          <FormField as="select" label={isAr ? 'الفئة' : 'Category'} required value={form.category_id}
            onChange={e => {
              const cat = categories.find(c => c.id === e.target.value);
              setForm(p => ({
                ...p, category_id: e.target.value,
                depreciation_method: cat?.depreciation_method ?? p.depreciation_method,
                useful_life_months: cat ? String(cat.useful_life_years * 12) : p.useful_life_months,
              }));
            }}>
            <option value="">{isAr ? 'اختر الفئة...' : 'Select category...'}</option>
            {categories.map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar : c.name}</option>)}
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'تاريخ الشراء' : 'Purchase Date'} required>
              <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.purchase_date} onChange={e => setForm(p => ({ ...p, purchase_date: e.target.value }))} />
            </FormField>
            <FormField as="custom" label={isAr ? 'تاريخ الإدراج' : 'In-Service Date'} required>
              <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.placed_in_service_date} onChange={e => setForm(p => ({ ...p, placed_in_service_date: e.target.value }))} />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'تكلفة الاقتناء (QAR)' : 'Cost (QAR)'} required>
              <input type="number" min="0" step="0.01" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm text-end" value={form.cost} onChange={e => setForm(p => ({ ...p, cost: e.target.value }))} />
            </FormField>
            <FormField as="custom" label={isAr ? 'قيمة الخردة (QAR)' : 'Salvage Value (QAR)'}>
              <input type="number" min="0" step="0.01" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm text-end" value={form.salvage_value} onChange={e => setForm(p => ({ ...p, salvage_value: e.target.value }))} />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'العمر الإنتاجي (شهر)' : 'Useful Life (months)'} required>
              <input type="number" min="1" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm text-end" value={form.useful_life_months} onChange={e => setForm(p => ({ ...p, useful_life_months: e.target.value }))} />
            </FormField>
            <FormField as="select" label={isAr ? 'طريقة الإهلاك' : 'Depreciation Method'} value={form.depreciation_method} onChange={e => setForm(p => ({ ...p, depreciation_method: e.target.value }))}>
              <option value="straight_line">{isAr ? 'القسط الثابت' : 'Straight Line'}</option>
              <option value="declining_balance">{isAr ? 'القسط المتناقص' : 'Declining Balance'}</option>
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'الموقع' : 'Location'}>
              <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.location} onChange={e => setForm(p => ({ ...p, location: e.target.value }))} />
            </FormField>
            <FormField as="custom" label={isAr ? 'الرقم التسلسلي' : 'Serial Number'}>
              <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm font-mono" value={form.serial_number} onChange={e => setForm(p => ({ ...p, serial_number: e.target.value }))} />
            </FormField>
          </div>

          <FormField as="custom" label={isAr ? 'مرجع فاتورة الشراء' : 'Purchase Invoice Ref'}>
            <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.purchase_invoice_ref} onChange={e => setForm(p => ({ ...p, purchase_invoice_ref: e.target.value }))} />
          </FormField>

          <FormField as="custom" label={isAr ? 'ملاحظات' : 'Notes'}>
            <textarea className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm resize-none" rows={3} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </FormField>

          {/* Depreciation preview */}
          {form.cost && form.useful_life_months && (
            <div className="bg-erp-workspace rounded-lg px-4 py-3 text-sm">
              <div className="flex items-center gap-2 text-erp-muted mb-1">
                <Calculator className="w-4 h-4" />
                <span className="font-medium">{isAr ? 'معاينة الإهلاك الشهري' : 'Monthly Depreciation Preview'}</span>
              </div>
              <span className="text-erp-primary font-semibold text-base">
                {fmtQAR(
                  Math.max(0,
                    (parseFloat(form.cost) - parseFloat(form.salvage_value || '0')) /
                    Math.max(1, parseInt(form.useful_life_months))
                  )
                )}
              </span>
              <span className="text-erp-muted text-xs ms-2">{isAr ? '/ شهر (ق. ثابت)' : '/ month (SL)'}</span>
            </div>
          )}

          {msg && <div className="text-sm text-red-600">{msg}</div>}

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setDrawerOpen(false)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{isAr ? 'إلغاء' : 'Cancel'}</button>
            <button onClick={handleSave} disabled={saving} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
              {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : (isAr ? 'حفظ' : 'Save')}
            </button>
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!disposeTarget}
        onClose={() => setDisposeTarget(null)}
        onConfirm={async () => {
          if (!disposeTarget) return;
          try {
            const { disposeAsset } = await import('../../api/assets');
            await disposeAsset({ asset_id: disposeTarget.id, disposal_date: new Date().toISOString().split('T')[0], method: 'write_off' });
            setDisposeTarget(null);
            load();
          } catch (e: any) { setMsg(e.message); }
        }}
        title={isAr ? 'استبعاد الأصل' : 'Dispose Asset'}
        message={disposeTarget ? (isAr ? `هل تريد استبعاد "${disposeTarget.name}"؟` : `Dispose asset "${disposeTarget.name}"?`) : ''}
        confirmLabel={isAr ? 'استبعاد' : 'Dispose'}
        confirmClass="bg-red-600 hover:bg-red-700"
      />
    </Shell>
  );
}
