import { useEffect, useState } from 'react';
import { Plus, Trash2, Edit2, Check, X } from 'lucide-react';
import { fetchAllVariants, updateCartonSize, fetchCartonDiscountTiers, upsertCartonDiscountTier, deleteCartonDiscountTier } from '../../api/products';
import type { CartonDiscountTier } from '../../api/products';
import { useAuth } from '../../contexts/AuthContext';
import { cartonPolicyForCount, validCartonSize } from '../../lib/cartonDiscount';
import { DataTable } from '../../components/ui/DataTable';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR } from '../../lib/format';

const EMPTY_TIER: Omit<CartonDiscountTier, 'id'> = {
  min_cartons: 1, max_cartons: null, discount: 0,
  label_en: '', label_ar: '', sort_order: 0,
};

export function DiscountPolicies() {
  const { isAr, lang } = useLang();
  const { employee } = useAuth();
  const canEdit = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;

  // Variants (units per carton)
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
  const [variantChanges, setVariantChanges] = useState<Record<string, string>>({});
  const [variantLoading, setVariantLoading] = useState(true);
  const [savingVariant, setSavingVariant] = useState<string | null>(null);

  // Carton discount tiers
  const [tiers, setTiers] = useState<CartonDiscountTier[]>([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  const [tiersError, setTiersError] = useState('');
  const [editingTier, setEditingTier] = useState<Partial<CartonDiscountTier> | null>(null);
  const [savingTier, setSavingTier] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [message, setMessage] = useState('');

  // Simulation state
  const [cartons, setCartons] = useState('1');
  const [price, setPrice] = useState('28');
  const [cost, setCost] = useState('');

  const qty = Number(cartons), unit = Number(price), c = Number(cost);
  const simTier = tiers.length
    ? tiers.find(t => qty >= t.min_cartons && (t.max_cartons === null || qty <= t.max_cartons))
    : cartonPolicyForCount(qty);
  const discounted = simTier && Number.isFinite(unit) && unit > 0 ? unit * (1 - simTier.discount / 100) : null;

  useEffect(() => {
    Promise.all([
      fetchAllVariants(),
      fetchCartonDiscountTiers(),
    ]).then(([v, t]) => {
      setVariants(v);
      setTiers(t);
    }).catch(e => {
      setMessage(e?.message ?? (isAr ? 'تعذر التحميل' : 'Could not load data'));
      setTiersError(e?.message ?? '');
    }).finally(() => {
      setVariantLoading(false);
      setTiersLoading(false);
    });
  }, []);

  const saveVariant = async (id: string) => {
    const value = variantChanges[id]?.trim();
    const n = value === '' ? null : Number(value);
    if (n !== null && !validCartonSize(n)) {
      setMessage(isAr ? 'أدخل عددًا صحيحًا من 1 إلى 10000.' : 'Enter a whole number from 1 to 10000.');
      return;
    }
    setSavingVariant(id); setMessage('');
    try {
      await updateCartonSize(id, n);
      setVariants(old => old.map(v => v.id === id ? { ...v, units_per_carton: n } : v));
      setVariantChanges(old => { const next = { ...old }; delete next[id]; return next; });
    } catch (e) { setMessage(String((e as { message?: string })?.message ?? e)); }
    finally { setSavingVariant(null); }
  };

  const openNewTier = () => setEditingTier({ ...EMPTY_TIER, sort_order: (tiers.length ? tiers[tiers.length - 1].sort_order : 0) + 10 });
  const openEditTier = (t: CartonDiscountTier) => setEditingTier({ ...t });
  const cancelTier = () => setEditingTier(null);

  const saveTier = async () => {
    if (!editingTier || savingTier) return;
    if (!editingTier.min_cartons || editingTier.discount === undefined) {
      setMessage(isAr ? 'الحد الأدنى والخصم مطلوبان.' : 'Min cartons and discount are required.');
      return;
    }
    setSavingTier(true); setMessage('');
    try {
      const saved = await upsertCartonDiscountTier(editingTier as any);
      setTiers(old => {
        const idx = old.findIndex(t => t.id === saved.id);
        return idx >= 0 ? old.map(t => t.id === saved.id ? saved : t) : [...old, saved];
      });
      setEditingTier(null);
    } catch (e) { setMessage(String((e as { message?: string })?.message ?? e)); }
    finally { setSavingTier(false); }
  };

  const confirmDelete = async () => {
    if (!deleteId || deleting) return;
    setDeleting(true);
    try {
      await deleteCartonDiscountTier(deleteId);
      setTiers(old => old.filter(t => t.id !== deleteId));
      setDeleteId(null);
    } catch (e) { setMessage(String((e as { message?: string })?.message ?? e)); setDeleteId(null); }
    finally { setDeleting(false); }
  };

  const tierColumns = [
    { key: 'min_cartons', header: isAr ? 'من' : 'From', sortable: true, render: (t: CartonDiscountTier) => t.min_cartons },
    { key: 'max_cartons', header: isAr ? 'إلى' : 'To', render: (t: CartonDiscountTier) => t.max_cartons ?? (isAr ? 'بلا حد' : 'Unlimited') },
    { key: 'discount', header: isAr ? 'الخصم' : 'Discount', render: (t: CartonDiscountTier) => t.discount + '%' },
    { key: 'label_en', header: isAr ? 'الشروط' : 'Terms', render: (t: CartonDiscountTier) => isAr ? t.label_ar : t.label_en },
    ...(canEdit ? [{
      key: 'id', header: '', hideable: false, render: (t: CartonDiscountTier) => (
        <div className="flex gap-1">
          <button type="button" onClick={() => openEditTier(t)}
            className="p-1 text-erp-primary hover:text-erp-primary-hover" title={isAr ? 'تعديل' : 'Edit'}>
            <Edit2 size={14} />
          </button>
          <button type="button" onClick={() => setDeleteId(t.id)}
            className="p-1 text-red-600 hover:text-red-800" title={isAr ? 'حذف' : 'Delete'}>
            <Trash2 size={14} />
          </button>
        </div>
      ),
    }] : []),
  ];

  return (
    <Shell title={isAr ? 'سياسات الخصومات' : 'Discount policies'}>
      <div className="space-y-5">
        <p className="p-3 rounded-lg bg-amber-50 text-amber-900 text-sm">
          {isAr
            ? 'تُحسب الشرائح على مجموع الكراتين الكاملة من كل الأصناف باستخدام قائمة الجملة. اضبط عدد العبوات لكل حجم أولاً. الشرائح فوق 50 كرتونة تحتاج تحقق المقدم أو موافقة الإدارة.'
            : 'Bands use total complete cartons across SKUs at Wholesale prices. Configure packaging first. Bands above 50 cartons require verified deposit or management approval.'}
        </p>

        {message && <p role="alert" className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-lg">{message}</p>}

        {/* Discount tier table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{isAr ? 'شرائح خصم الكميات' : 'Quantity discount bands'}</h2>
            {canEdit && (
              <button type="button" onClick={openNewTier}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
                <Plus size={14} />{isAr ? 'شريحة جديدة' : 'New band'}
              </button>
            )}
          </div>

          {tiersError && !tiersLoading && (
            <p className="text-sm text-amber-700 bg-amber-50 px-3 py-2 rounded-lg">
              {isAr ? 'جارٍ استخدام الشرائح الافتراضية — طبّق الـ migration لتفعيل التعديل.' : 'Using default bands — apply the DB migration to enable editing.'}
            </p>
          )}

          {/* Inline edit form */}
          {editingTier && (
            <div className="border border-erp-border rounded-xl p-4 bg-white space-y-3">
              <h3 className="font-medium text-sm">{editingTier.id ? (isAr ? 'تعديل الشريحة' : 'Edit band') : (isAr ? 'شريحة جديدة' : 'New band')}</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                <label>
                  {isAr ? 'من (كرتون)' : 'From (cartons)'}
                  <input type="number" min="1" className="mt-1 block w-full border border-erp-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={editingTier.min_cartons ?? ''} onChange={e => setEditingTier(t => ({ ...t!, min_cartons: Number(e.target.value) }))} />
                </label>
                <label>
                  {isAr ? 'إلى (فارغ = بلا حد)' : 'To (blank = unlimited)'}
                  <input type="number" min="1" className="mt-1 block w-full border border-erp-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={editingTier.max_cartons ?? ''} onChange={e => setEditingTier(t => ({ ...t!, max_cartons: e.target.value ? Number(e.target.value) : null }))} />
                </label>
                <label>
                  {isAr ? 'نسبة الخصم %' : 'Discount %'}
                  <input type="number" min="0" max="99" step="0.01" className="mt-1 block w-full border border-erp-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={editingTier.discount ?? ''} onChange={e => setEditingTier(t => ({ ...t!, discount: Number(e.target.value) }))} />
                </label>
                <label className="col-span-2 md:col-span-1">
                  {isAr ? 'الشروط (AR)' : 'Terms (AR)'}
                  <input className="mt-1 block w-full border border-erp-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={editingTier.label_ar ?? ''} onChange={e => setEditingTier(t => ({ ...t!, label_ar: e.target.value }))} />
                </label>
                <label className="col-span-2">
                  {isAr ? 'الشروط (EN)' : 'Terms (EN)'}
                  <input className="mt-1 block w-full border border-erp-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={editingTier.label_en ?? ''} onChange={e => setEditingTier(t => ({ ...t!, label_en: e.target.value }))} />
                </label>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => void saveTier()} disabled={savingTier}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm disabled:opacity-50">
                  {savingTier ? <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Check size={14} />}
                  {isAr ? 'حفظ' : 'Save'}
                </button>
                <button type="button" onClick={cancelTier}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-erp-border text-erp-text text-sm">
                  <X size={14} />{isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </div>
          )}

          <DataTable data={tiers} keyField="id" loading={tiersLoading} lang={lang} columns={tierColumns as any} />
        </section>

        {/* Units per carton */}
        <section className="space-y-3">
          <h2 className="font-semibold">{isAr ? 'عدد العبوات داخل الكرتونة' : 'Units per carton'}</h2>
          <p className="text-sm text-erp-muted">
            {isAr
              ? 'اضبط العدد لكل SKU. الخانة الفارغة تعني أن التعبئة غير محددة؛ لا يطبق النظام خصم الكميات قبل إكمال البيانات.'
              : 'Set the count per SKU. Blank means packaging is unknown; quantity policy cannot apply until all selected SKUs are configured.'}
          </p>
          <DataTable data={variants} keyField="id" loading={variantLoading} lang={lang} exportFilename="carton-configuration" columns={[
            { key: 'sku', header: 'SKU', sortable: true },
            { key: 'products', header: isAr ? 'المنتج' : 'Product', render: (v: typeof variants[0]) => isAr ? v.products.name_ar || v.products.name : v.products.name },
            { key: 'size', header: isAr ? 'الحجم' : 'Size' },
            {
              key: 'units_per_carton', header: isAr ? 'عبوات / كرتونة' : 'Units / carton',
              render: (v: typeof variants[0]) => canEdit
                ? <input type="number" min="1" max="10000" step="1" aria-label={v.sku + (isAr ? ' عدد العبوات' : ' units per carton')}
                    className="w-24 border border-erp-border rounded px-2 py-1"
                    value={variantChanges[v.id] ?? v.units_per_carton ?? ''}
                    onChange={e => setVariantChanges(old => ({ ...old, [v.id]: e.target.value }))} />
                : v.units_per_carton ?? '—'
            },
            {
              key: 'id', header: isAr ? 'الإجراءات' : 'Actions',
              render: (v: typeof variants[0]) => canEdit
                ? <button disabled={savingVariant !== null || variantChanges[v.id] === undefined} onClick={() => void saveVariant(v.id)}
                    className="rounded px-3 py-1 bg-erp-primary text-white text-xs disabled:opacity-40">
                    {savingVariant === v.id ? '…' : isAr ? 'حفظ' : 'Save'}
                  </button>
                : null
            },
          ] as any} />
        </section>

        {/* Simulation */}
        <section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4">
          <h2 className="font-semibold">{isAr ? 'محاكاة الخصم وهامش الربح' : 'Discount and margin simulation'}</h2>
          <div className="grid md:grid-cols-3 gap-3 my-3">
            <label>
              {isAr ? 'عدد الكراتين' : 'Cartons'}
              <input className="mt-1 block w-full border rounded p-2" type="number" min="1" step="1" value={cartons} onChange={e => setCartons(e.target.value)} />
            </label>
            <label>
              {isAr ? 'سعر الجملة للوحدة (ر.ق)' : 'Wholesale unit price QAR'}
              <input className="mt-1 block w-full border rounded p-2" type="number" min="0" value={price} onChange={e => setPrice(e.target.value)} />
            </label>
            <label>
              {isAr ? 'تكلفة الوحدة (ر.ق)' : 'Unit cost QAR'}
              <input className="mt-1 block w-full border rounded p-2" type="number" min="0" value={cost} onChange={e => setCost(e.target.value)} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div>{isAr ? 'الخصم' : 'Discount'}<strong className="block">{simTier ? simTier.discount + '%' : '—'}</strong></div>
            <div>{isAr ? 'بعد الخصم' : 'After discount'}<strong className="block">{discounted == null ? '—' : fmtQAR(discounted)}</strong></div>
            <div>{isAr ? 'هامش الربح' : 'Margin'}<strong className="block">
              {discounted != null && discounted > 0 && cost.trim() && Number.isFinite(c) && c >= 0
                ? ((discounted - c) / discounted * 100).toFixed(2) + '%' : '—'}
            </strong></div>
          </div>
          {simTier && <p className="mt-3 text-sm">{isAr ? ((simTier as any).label_ar ?? (simTier as any).ar) : ((simTier as any).label_en ?? (simTier as any).en)}</p>}
        </section>
      </div>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title={isAr ? 'حذف الشريحة' : 'Delete band'}
        message={isAr ? 'هل تريد حذف هذه الشريحة نهائياً؟' : 'Delete this discount band permanently?'}
      />
    </Shell>
  );
}
