import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchSuppliers, upsertSupplier, deleteSupplier } from '../../api/suppliers';
import type { Supplier } from '../../api/types';

export function SupplierList() {
  const { lang, isAr } = useLang();
  const [, navigate] = useLocation();
  const [rows, setRows] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Supplier>>({});
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    fetchSuppliers().then(setRows).catch(e => setMsg(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.name.toLowerCase().includes(q) || r.supplier_number.toLowerCase().includes(q);
  });

  const handleSave = async () => {
    if (!editing.name) return;
    setSaving(true);
    try {
      await upsertSupplier(editing);
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await deleteSupplier(deleteId);
      setDeleteId(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
      setDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Supplier>[] = [
    { key: 'supplier_number', header: t('suppliers.code', lang), sortable: true },
    {
      key: 'name', header: t('suppliers.nameEn', lang), sortable: true,
      render: r => isAr ? (r.name_ar || r.name) : r.name,
    },
    { key: 'phone', header: t('customers.phone', lang), render: r => r.phone ?? '—' },
    { key: 'currency', header: t('suppliers.currency', lang) },
    { key: 'payment_terms', header: t('suppliers.paymentTerms', lang), align: 'right', render: r => `${r.payment_terms ?? 30}d` },
    {
      key: 'is_active', header: t('common.status', lang),
      render: r => <StatusPill status={r.is_active ? 'active' : 'inactive'} lang={lang} />,
    },
    {
      key: 'id', header: '',
      render: r => (
        <div className="flex items-center gap-1 justify-end">
          <button aria-label={isAr ? 'تعديل' : 'Edit'}
            onClick={e => { e.stopPropagation(); setEditing(r as Supplier); setDrawerOpen(true); }}
            className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-erp-muted hover:text-erp-primary transition-colors">
            <Pencil size={14} />
          </button>
          <button aria-label={isAr ? 'حذف' : 'Delete'}
            onClick={e => { e.stopPropagation(); setDeleteId(r.id); }}
            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-erp-muted hover:text-red-600 transition-colors">
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <Shell title={t('suppliers.title', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex gap-3 items-center justify-between">
          <SearchBar value={search} onChange={setSearch} placeholder={`${t('common.search', lang)}…`} />
          <button onClick={() => { setEditing({ payment_terms: 30, currency: 'USD', is_active: true }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('suppliers.add', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id"
          loading={loading} emptyMessage={t('common.noData', lang)}
          stickyHeader defaultPageSize={25} exportFilename="suppliers" lang={lang}
          onRowClick={(row: any) => navigate(`/erp/suppliers/${row.id}`)} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={editing.id ? t('common.edit', lang) : t('suppliers.add', lang)}
        footer={
          <>
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-erp-border dark:border-gray-600 rounded-lg text-erp-text dark:text-gray-300">{t('common.cancel', lang)}</button>
            <button onClick={handleSave} disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('common.save', lang)}
            </button>
          </>
        }>
        <div className="space-y-4">
          <FormField label={t('suppliers.nameEn', lang)} required value={editing.name ?? ''}
            onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} />
          <FormField label={isAr ? 'الاسم (عربي)' : 'Name (AR)'} value={editing.name_ar ?? ''}
            onChange={e => setEditing(p => ({ ...p, name_ar: e.target.value }))} />
          <FormField label={t('customers.phone', lang)} value={editing.phone ?? ''}
            onChange={e => setEditing(p => ({ ...p, phone: e.target.value }))} />
          <FormField label={isAr ? 'البريد الإلكتروني' : 'Email'} type="email" value={editing.email ?? ''}
            onChange={e => setEditing(p => ({ ...p, email: e.target.value }))} />
          <FormField as="select" label={t('suppliers.currency', lang)}
            value={editing.currency ?? 'USD'} onChange={e => setEditing(p => ({ ...p, currency: e.target.value as any }))}>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="QAR">QAR</option>
          </FormField>
          <FormField label={t('suppliers.paymentTerms', lang)} type="number" min="0" value={editing.payment_terms ?? 30}
            onChange={e => setEditing(p => ({ ...p, payment_terms: parseInt(e.target.value) || 30 }))} />
          <FormField as="select" label={t('common.status', lang)}
            value={editing.is_active ? 'true' : 'false'} onChange={e => setEditing(p => ({ ...p, is_active: e.target.value === 'true' }))}>
            <option value="true">{isAr ? 'نشط' : 'Active'}</option>
            <option value="false">{isAr ? 'غير نشط' : 'Inactive'}</option>
          </FormField>
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={isAr ? 'حذف المورد' : 'Delete Supplier'}
        message={isAr ? 'هل أنت متأكد من حذف هذا المورد؟ لا يمكن التراجع عن هذا الإجراء.' : 'Are you sure you want to delete this supplier? This action cannot be undone.'}
      />
    </Shell>
  );
}
