import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Star, Eye, EyeOff, Download, X, Save } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { DataTable } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { exportCsv } from '../../lib/export';
import { fmtQAR } from '../../lib/format';
import {
  fetchWebsiteCatalog,
  upsertWebsiteCatalogItem,
  deleteWebsiteCatalogItem,
  type WebsiteCatalogItem,
} from '../../api/website';

type FormState = {
  id?: string;
  name: string;
  name_ar: string;
  category: string;
  description: string;
  description_ar: string;
  price: string;
  status: string;
  is_featured: boolean;
  display_order: string;
  image_url: string;
  suitable_for: string;
  dilution_ratio: string;
};

const EMPTY_FORM: FormState = {
  name: '', name_ar: '', category: '', description: '', description_ar: '',
  price: '', status: 'active', is_featured: false, display_order: '0',
  image_url: '', suitable_for: '', dilution_ratio: '',
};

export function WebsiteCatalog() {
  const { lang, isAr } = useLang();
  const ar = lang === 'ar';
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('website', 'edit');

  const [items, setItems] = useState<WebsiteCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [search, setSearch] = useState('');

  const load = () => {
    setLoading(true);
    fetchWebsiteCatalog()
      .then(setItems)
      .catch(e => setMsg({ type: 'err', text: e.message }))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = items.filter(it => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      it.name.toLowerCase().includes(q) ||
      (it.name_ar ?? '').toLowerCase().includes(q) ||
      (it.category ?? '').toLowerCase().includes(q)
    );
  });

  const openCreate = () => { setForm(EMPTY_FORM); setModalOpen(true); };
  const openEdit = (it: WebsiteCatalogItem) => {
    setForm({
      id: it.id,
      name: it.name,
      name_ar: it.name_ar ?? '',
      category: it.category ?? '',
      description: it.description ?? '',
      description_ar: it.description_ar ?? '',
      price: it.price != null ? String(it.price) : '',
      status: it.status,
      is_featured: it.is_featured,
      display_order: String(it.display_order),
      image_url: it.image_url ?? '',
      suitable_for: it.suitable_for ?? '',
      dilution_ratio: it.dilution_ratio ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setMsg({ type: 'err', text: ar ? 'اسم المنتج مطلوب' : 'Product name is required' });
      return;
    }
    setSaving(true);
    try {
      await upsertWebsiteCatalogItem({
        ...(form.id ? { id: form.id } : {}),
        name: form.name.trim(),
        name_ar: form.name_ar.trim() || null,
        category: form.category.trim() || null,
        description: form.description.trim() || null,
        description_ar: form.description_ar.trim() || null,
        price: form.price ? parseFloat(form.price) : null,
        status: form.status,
        is_featured: form.is_featured,
        display_order: parseInt(form.display_order, 10) || 0,
        image_url: form.image_url.trim() || null,
        suitable_for: form.suitable_for.trim() || null,
        dilution_ratio: form.dilution_ratio.trim() || null,
      });
      setModalOpen(false);
      setMsg({ type: 'ok', text: ar ? 'تم الحفظ' : 'Saved' });
      load();
    } catch (e: unknown) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (it: WebsiteCatalogItem) => {
    if (!canEdit) return;
    const newStatus = it.status === 'active' ? 'inactive' : 'active';
    try {
      await upsertWebsiteCatalogItem({ id: it.id, status: newStatus });
      setItems(prev => prev.map(r => r.id === it.id ? { ...r, status: newStatus } : r));
    } catch (e: unknown) {
      setMsg({ type: 'err', text: (e as Error).message });
    }
  };

  const toggleFeatured = async (it: WebsiteCatalogItem) => {
    if (!canEdit) return;
    try {
      await upsertWebsiteCatalogItem({ id: it.id, is_featured: !it.is_featured });
      setItems(prev => prev.map(r => r.id === it.id ? { ...r, is_featured: !r.is_featured } : r));
    } catch (e: unknown) {
      setMsg({ type: 'err', text: (e as Error).message });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await deleteWebsiteCatalogItem(deleteId);
      setDeleteId(null);
      setMsg({ type: 'ok', text: ar ? 'تم الحذف' : 'Deleted' });
      load();
    } catch (e: unknown) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    const headers = [
      ar ? 'الاسم' : 'Name',
      ar ? 'الاسم بالعربي' : 'Name (AR)',
      ar ? 'الفئة' : 'Category',
      ar ? 'السعر' : 'Price',
      ar ? 'الحالة' : 'Status',
      ar ? 'مميز' : 'Featured',
      ar ? 'ترتيب العرض' : 'Display Order',
    ];
    const rows = filtered.map(it => [
      it.name, it.name_ar ?? '', it.category ?? '',
      it.price ?? '', it.status, it.is_featured ? 'Yes' : 'No', it.display_order,
    ]);
    exportCsv(headers, rows, 'website-catalog');
  };

  const columns = [
    {
      key: 'display_order',
      header: ar ? 'الترتيب' : '#',
      className: 'w-12 text-center text-erp-muted',
      render: (it: WebsiteCatalogItem) => <span className="tabular-nums text-xs">{it.display_order}</span>,
    },
    {
      key: 'name',
      header: ar ? 'المنتج' : 'Product',
      render: (it: WebsiteCatalogItem) => (
        <div>
          <div className="font-medium text-erp-text">{isAr ? it.name_ar || it.name : it.name}</div>
          {it.category && <div className="text-xs text-erp-muted">{it.category}</div>}
        </div>
      ),
    },
    {
      key: 'price',
      header: ar ? 'السعر' : 'Price',
      className: 'text-end tabular-nums',
      render: (it: WebsiteCatalogItem) => it.price != null ? fmtQAR(it.price) : '—',
    },
    {
      key: 'is_featured',
      header: ar ? 'مميز' : 'Featured',
      className: 'text-center',
      render: (it: WebsiteCatalogItem) => (
        <button
          onClick={() => toggleFeatured(it)}
          disabled={!canEdit}
          className={`p-1 rounded transition-colors ${
            it.is_featured ? 'text-erp-gold' : 'text-gray-300 hover:text-erp-gold'
          } disabled:cursor-default`}
          title={it.is_featured ? (ar ? 'إزالة التمييز' : 'Remove featured') : (ar ? 'تمييز' : 'Mark featured')}
        >
          <Star size={16} fill={it.is_featured ? 'currentColor' : 'none'} />
        </button>
      ),
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: (it: WebsiteCatalogItem) => <StatusPill status={it.status as 'active' | 'inactive'} lang={lang} />,
    },
    {
      key: 'actions',
      header: '',
      className: 'w-24',
      render: (it: WebsiteCatalogItem) => (
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={() => toggleStatus(it)}
            disabled={!canEdit}
            className="p-1.5 text-erp-muted hover:text-erp-primary rounded disabled:opacity-40"
            title={it.status === 'active' ? (ar ? 'إخفاء من الموقع' : 'Hide from website') : (ar ? 'إظهار في الموقع' : 'Show on website')}
          >
            {it.status === 'active' ? <Eye size={15} /> : <EyeOff size={15} />}
          </button>
          {canEdit && (
            <button
              onClick={() => openEdit(it)}
              className="p-1.5 text-erp-muted hover:text-erp-primary rounded"
              title={ar ? 'تعديل' : 'Edit'}
            >
              <Edit2 size={15} />
            </button>
          )}
          {hasPermission('website', 'delete') && (
            <button
              onClick={() => setDeleteId(it.id)}
              className="p-1.5 text-erp-muted hover:text-red-500 rounded"
              title={ar ? 'حذف' : 'Delete'}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'كتالوج الموقع' : 'Website Catalog'}>
      <div className="space-y-4">
        {msg && (
          <div className={`flex items-center gap-2 text-sm px-4 py-2 rounded-lg ${
            msg.type === 'err'
              ? 'bg-red-50 text-red-700 border border-red-200'
              : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            {msg.text}
            <button onClick={() => setMsg(null)} className="ms-auto opacity-60 hover:opacity-100">×</button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={ar ? 'بحث...' : 'Search...'}
            className="border border-erp-border rounded-lg px-3 py-2 text-sm w-60 focus:outline-none focus:ring-2 focus:ring-erp-primary"
          />
          <div className="flex gap-2">
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50"
            >
              <Download size={14} />
              {ar ? 'تصدير' : 'Export'}
            </button>
            {canEdit && (
              <button
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium"
              >
                <Plus size={14} />
                {ar ? 'إضافة منتج' : 'Add Product'}
              </button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <DataTable
            columns={columns}
            data={filtered}
            loading={loading}
            keyField="id"
            lang={lang}
            defaultPageSize={25}
            emptyMessage={ar ? 'لا توجد منتجات في الكتالوج' : 'No products in the catalog'}
          />
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-erp-border">
              <h2 className="font-semibold text-erp-text">
                {form.id ? (ar ? 'تعديل المنتج' : 'Edit Product') : (ar ? 'إضافة منتج جديد' : 'Add Product')}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-erp-muted hover:text-erp-text">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'الاسم (إنجليزي) *' : 'Name (English) *'}
                  </label>
                  <input
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'الاسم (عربي)' : 'Name (Arabic)'}
                  </label>
                  <input
                    value={form.name_ar}
                    onChange={e => setForm(f => ({ ...f, name_ar: e.target.value }))}
                    dir="rtl"
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'الفئة' : 'Category'}
                  </label>
                  <input
                    value={form.category}
                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'السعر (ر.ق)' : 'Price (QAR)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.price}
                    onChange={e => setForm(f => ({ ...f, price: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'الحالة' : 'Status'}
                  </label>
                  <select
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  >
                    <option value="active">{ar ? 'نشط (ظاهر في الموقع)' : 'Active (visible)'}</option>
                    <option value="inactive">{ar ? 'غير نشط (مخفي)' : 'Inactive (hidden)'}</option>
                    <option value="draft">{ar ? 'مسودة' : 'Draft'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'ترتيب العرض' : 'Display Order'}
                  </label>
                  <input
                    type="number"
                    value={form.display_order}
                    onChange={e => setForm(f => ({ ...f, display_order: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'رابط الصورة' : 'Image URL'}
                  </label>
                  <input
                    value={form.image_url}
                    onChange={e => setForm(f => ({ ...f, image_url: e.target.value }))}
                    placeholder="https://..."
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'مناسب لـ' : 'Suitable For'}
                  </label>
                  <input
                    value={form.suitable_for}
                    onChange={e => setForm(f => ({ ...f, suitable_for: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'نسبة التخفيف' : 'Dilution Ratio'}
                  </label>
                  <input
                    value={form.dilution_ratio}
                    onChange={e => setForm(f => ({ ...f, dilution_ratio: e.target.value }))}
                    placeholder="1:10"
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'الوصف (إنجليزي)' : 'Description (English)'}
                  </label>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-erp-muted mb-1">
                    {ar ? 'الوصف (عربي)' : 'Description (Arabic)'}
                  </label>
                  <textarea
                    rows={3}
                    dir="rtl"
                    value={form.description_ar}
                    onChange={e => setForm(f => ({ ...f, description_ar: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.is_featured}
                      onChange={e => setForm(f => ({ ...f, is_featured: e.target.checked }))}
                      className="rounded border-erp-border text-erp-primary"
                    />
                    <Star size={14} className="text-erp-gold" />
                    <span className="text-sm text-erp-text">
                      {ar ? 'منتج مميز (يظهر في الصفحة الرئيسية)' : 'Featured product (shown on homepage)'}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex gap-2 justify-end p-5 border-t border-erp-border">
              <button
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg disabled:opacity-50"
              >
                <Save size={14} />
                {saving ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ' : 'Save')}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteId}
        title={ar ? 'حذف المنتج' : 'Delete Product'}
        message={ar ? 'هل أنت متأكد من حذف هذا المنتج من كتالوج الموقع؟ لا يمكن التراجع.' : 'Delete this product from the website catalog? This cannot be undone.'}
        confirmLabel={ar ? 'حذف' : 'Delete'}
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteId(null)}
      />
    </Shell>
  );
}
