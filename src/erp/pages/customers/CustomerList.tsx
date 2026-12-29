import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Eye } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { CustomerRegistrationReview } from './CustomerRegistrationReview';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchCustomers, upsertCustomer, deleteCustomer } from '../../api/customers';
import type { Customer } from '../../api/types';
import { fmtQAR } from '../../lib/format';

export function CustomerList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const {hasPermission}=useAuth();
  const [rows, setRows] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Customer>>({});
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    fetchCustomers().then(setRows).catch(e => setMsg(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.name.toLowerCase().includes(q) || r.name_ar?.toLowerCase().includes(q) || r.customer_number.toLowerCase().includes(q);
  });

  const openNew = () => { setEditing({ credit_limit: 0, payment_terms: 30, type: 'business', is_active: true }); setDrawerOpen(true); };
  const openEdit = (r: Customer) => { setEditing(r); setDrawerOpen(true); };

  const handleSave = async () => {
    if (!editing.name) return;
    setSaving(true);
    try {
      await upsertCustomer(editing);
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
      await deleteCustomer(deleteId);
      setDeleteId(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
      setDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Customer>[] = [
    { key: 'customer_number', header: t('customers.code', lang), sortable: true },
    {
      key: 'name', header: t('customers.nameEn', lang), sortable: true,
      render: r => isAr ? (r.name_ar || r.name) : r.name,
    },
    { key: 'phone', header: t('customers.phone', lang), render: r => r.phone ?? '—' },
    { key: 'city', header: t('customers.city', lang), render: r => r.city ?? '—' },
    {
      key: 'type', header: isAr ? 'النوع' : 'Type',
      render: r => (
        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-erp-muted">
          {r.type === 'individual' ? (isAr ? 'فرد' : 'Individual') : (isAr ? 'شركة' : 'Business')}
        </span>
      ),
    },
    {
      key: 'credit_limit', header: t('customers.creditLimit', lang), align: 'right', sortable: true,
      render: r => fmtQAR(r.credit_limit),
    },
    {
      key: 'is_active', header: t('common.status', lang),
      render: r => <StatusPill status={r.is_active ? 'active' : 'inactive'} lang={lang} />,
    },
    {
      key: 'id', header: '',
      render: r => (
        <div className="flex items-center gap-1 justify-end">
          <Link href={`/erp/customers/${r.id}`}>
            <a aria-label={isAr ? 'عرض' : 'View'}
              className="p-1.5 rounded hover:bg-erp-primary/10 text-erp-muted hover:text-erp-primary transition-colors"
              onClick={e => e.stopPropagation()}>
              <Eye size={14} />
            </a>
          </Link>
          <button aria-label={isAr ? 'تعديل' : 'Edit'}
            onClick={e => { e.stopPropagation(); openEdit(r); }}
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
    <Shell title={t('customers.title', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex gap-3 items-center justify-between">
          <SearchBar value={search} onChange={setSearch} placeholder={`${t('common.search', lang)}…`} />
          <button onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('customers.add', lang)}
          </button>
        </div>
        {hasPermission('customers','approve')&&<CustomerRegistrationReview ar={isAr} lang={lang} customers={rows} onReviewed={load}/>}
        <DataTable data={filtered} columns={columns} keyField="id"
          loading={loading} emptyMessage={t('common.noData', lang)}
          stickyHeader defaultPageSize={25} exportFilename="customers" lang={lang}
          onRowClick={(row) => navigate(`/erp/customers/${row.id}`)} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={editing.id ? t('common.edit', lang) : t('customers.add', lang)}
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
          <FormField label={t('customers.nameEn', lang)} required value={editing.name ?? ''}
            onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} />
          <FormField label={t('customers.nameAr', lang)} value={editing.name_ar ?? ''}
            onChange={e => setEditing(p => ({ ...p, name_ar: e.target.value }))} />
          <FormField label={t('customers.phone', lang)} type="tel" value={editing.phone ?? ''}
            onChange={e => setEditing(p => ({ ...p, phone: e.target.value }))} />
          <FormField label={isAr ? 'البريد الإلكتروني' : 'Email'} type="email" value={editing.email ?? ''}
            onChange={e => setEditing(p => ({ ...p, email: e.target.value }))} />
          <FormField label={t('customers.city', lang)} value={editing.city ?? ''}
            onChange={e => setEditing(p => ({ ...p, city: e.target.value }))} />
          <FormField as="select" label={isAr ? 'نوع العميل' : 'Customer Type'}
            value={editing.type ?? 'business'} onChange={e => setEditing(p => ({ ...p, type: e.target.value as any }))}>
            <option value="business">{isAr ? 'شركة' : 'Business'}</option>
            <option value="individual">{isAr ? 'فرد' : 'Individual'}</option>
          </FormField>
          <FormField label={t('customers.creditLimit', lang)} type="number" min="0" step="100" value={editing.credit_limit ?? 0}
            onChange={e => setEditing(p => ({ ...p, credit_limit: parseFloat(e.target.value) || 0 }))} />
          <FormField label={isAr ? 'شروط الدفع (أيام)' : 'Payment Terms (days)'} type="number" min="0" value={editing.payment_terms ?? 30}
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
        title={isAr ? 'حذف العميل' : 'Delete Customer'}
        message={isAr ? 'هل أنت متأكد من حذف هذا العميل؟ لا يمكن التراجع عن هذا الإجراء.' : 'Are you sure you want to delete this customer? This action cannot be undone.'}
      />
    </Shell>
  );
}
