import { useEffect, useState } from 'react';
import { Plus, FlaskConical, List, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';

import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchProducts, fetchCategories, upsertProduct, togglePublished, deleteProducts } from '../../api/products';
import type { Product, Category } from '../../api/types';
import { Link, useLocation } from 'wouter';

export function ProductList() {
  const { lang, isAr } = useLang();
  const { hasPermission } = useAuth();
  const [, navigate] = useLocation();
  const canDelete = hasPermission('products', 'delete');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchProducts(), fetchCategories()])
      .then(([p, c]) => { setProducts(p); setCategories(c); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = products.filter(p => {
    const q = search.toLowerCase();
    const matchSearch = !q || p.name.toLowerCase().includes(q) || p.name_ar?.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q);
    const matchCat = !catFilter || p.category_id === catFilter;
    return matchSearch && matchCat;
  });

  const openNew = () => { setEditing({ is_published: false, features: [] }); setDrawerOpen(true); };
  const openEdit = (p: Product) => { setEditing(p); setDrawerOpen(true); };

  const handleSave = async () => {
    if (!editing?.name || !editing?.name_ar) return;
    setSaving(true);
    try {
      await upsertProduct(editing);
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p: Product) => {
    try {
      await togglePublished(p.id, !p.is_published);
      setProducts(prev => prev.map(x => x.id === p.id ? { ...x, is_published: !p.is_published } : x));
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try { await deleteProducts(deleteIds); setDeleteIds([]); setSelected(new Set()); load(); }
    catch (e: any) { setMsg(e?.code==='23503'?(isAr?'لا يمكن حذف منتج مرتبط بسجل مخزني أو مالي.':'A product linked to stock or financial history cannot be deleted.'):e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<Product>[] = [
    { key: 'image_url', header: isAr ? 'الصورة' : 'Image', render: p => p.image_url ? <img src={p.image_url} alt={p.name} className="h-12 w-12 object-contain rounded" loading="lazy" /> : '—' },
    { key: 'sku', header: t('products.sku', lang), sortable: true },
    {
      key: 'name',
      header: t('products.nameEn', lang),
      sortable: true,
      render: p => isAr ? (p.name_ar || p.name) : p.name,
    },
    {
      key: 'category_id',
      header: t('products.category', lang),
      render: p => {
        const cat = p.product_categories as unknown as Category | undefined;
        if (!cat) return '—';
        return isAr ? cat.name_ar : cat.name;
      },
    },
    {
      key: 'is_published',
      header: t('products.published', lang),
      align: 'center',
      render: p => (
        <button disabled={p.status === 'discontinued'} onClick={e => { e.stopPropagation(); handleToggle(p); }}
          className={`text-xs px-2 py-0.5 rounded-full font-medium transition-colors ${p.is_published ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200' : 'bg-gray-100 text-gray-500 dark:bg-gray-700'}`}>
          {p.status === 'discontinued' ? (isAr ? 'موقوف' : 'Discontinued') : p.is_published ? t('products.published', lang) : t('products.draft', lang)}
        </button>
      ),
    },
    {
      key: 'product_variants',
      header: t('products.variants', lang),
      align: 'center',
      render: p => (p.product_variants as any[])?.length ?? 0,
    },
    {
      key: 'id',
      header: t('common.actions', lang),
      render: p => (
        <div className="flex gap-2 items-center"><button onClick={e => { e.stopPropagation(); openEdit(p); }}
          className="text-xs text-erp-primary hover:underline">
          {t('common.edit', lang)}
        </button>{canDelete && <button title={isAr ? 'حذف' : 'Delete'} onClick={e => { e.stopPropagation(); setDeleteIds([p.id]); }} className="text-red-600"><Trash2 size={15} /></button>}</div>
      ),
    },
  ];

  return (
    <Shell title={t('products.title', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="flex gap-3 items-center">
            <SearchBar value={search} onChange={setSearch} placeholder={`${t('common.search', lang)}…`} />
            <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
              className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm">
              <option value="">{t('products.category', lang)}: {lang === 'ar' ? 'الكل' : 'All'}</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{isAr ? c.name_ar : c.name}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            {hasPermission('website','view') && <Link href="/erp/website/catalog" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm">{isAr ? 'كتالوج الموقع الإلكتروني' : 'Website catalog'}</Link>}
            <Link href="/erp/products/prices">
              <a className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">
                <List size={15} /> {t('products.priceList', lang)}
              </a>
            </Link>
            <Link href="/erp/products/dilution">
              <a className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">
                <FlaskConical size={15} /> {t('products.dilutionCalc', lang)}
              </a>
            </Link>
            <button onClick={openNew}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
              <Plus size={15} /> {t('products.addProduct', lang)}
            </button>
          </div>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading}
          emptyMessage={t('common.noData', lang)} onRowClick={p => navigate(`/erp/products/${(p as unknown as Product).id}`)} stickyHeader
          defaultPageSize={25} exportFilename="products" lang={lang} selectable={canDelete} selectedKeys={selected} onSelectionChange={setSelected}
          renderBulkActions={keys => <button className="text-red-600 text-sm font-medium" onClick={() => setDeleteIds([...keys])}>{isAr ? 'حذف المحدد' : 'Delete selected'}</button>} />
      </div>

      <ConfirmDialog open={deleteIds.length > 0} onClose={() => setDeleteIds([])} onConfirm={handleDelete} loading={saving} title={isAr ? 'حذف المنتجات' : 'Delete products'} message={isAr ? 'سيتم حذف المنتجات غير المرتبطة نهائيًا. لن يسمح النظام بحذف منتج مرتبط بمخزون أو سعر أو فاتورة أو عهدة.' : 'Unused products will be permanently deleted. Products with stock, prices, invoices or custody records are protected.'} />
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={editing?.id ? t('common.edit', lang) : t('products.addProduct', lang)}
        footer={
          <>
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
            <button onClick={handleSave} disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
              {saving ? t('common.loading', lang) : t('common.save', lang)}
            </button>
          </>
        }>
        <div className="space-y-4">
          <FormField label={t('products.nameEn', lang)} required value={editing?.name ?? ''}
            onChange={e => setEditing(prev => ({ ...prev, name: e.target.value }))} />
          <FormField label={t('products.nameAr', lang)} required value={editing?.name_ar ?? ''}
            onChange={e => setEditing(prev => ({ ...prev, name_ar: e.target.value }))} />
          <FormField label={`${t('products.sku', lang)} (${isAr ? 'اختياري — يُولَّد تلقائياً' : 'optional — auto-generated'})`}
            value={editing?.sku ?? ''}
            onChange={e => setEditing(prev => ({ ...prev, sku: e.target.value }))} />
          <FormField as="select" label={t('products.category', lang)}
            value={editing?.category_id ?? ''}
            onChange={e => setEditing(prev => ({ ...prev, category_id: e.target.value || null }))}>
            <option value="">—</option>
            {categories.map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar : c.name}</option>)}
          </FormField>
          <FormField as="textarea" label={t('products.features', lang)}
            hint="One feature per line"
            value={(editing?.features ?? []).join('\n')}
            onChange={e => setEditing(prev => ({ ...prev, features: e.target.value.split('\n').filter(Boolean) }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
