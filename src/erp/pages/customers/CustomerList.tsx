import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchCustomers, upsertCustomer } from '../../api/customers';
import type { Customer } from '../../api/types';
import { fmtQAR } from '../../lib/format';

export function CustomerList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Customer>>({});
  const [saving, setSaving] = useState(false);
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

  const columns: Column<Customer>[] = [
    { key: 'customer_number', header: t('customers.code', lang), sortable: true },
    {
      key: 'name', header: t('customers.nameEn', lang), sortable: true,
      render: r => isAr ? (r.name_ar || r.name) : r.name,
    },
    { key: 'phone', header: t('customers.phone', lang), render: r => r.phone ?? '—' },
    { key: 'city', header: t('customers.city', lang), render: r => r.city ?? '—' },
    {
      key: 'credit_limit', header: t('customers.creditLimit', lang), align: 'right', sortable: true,
      render: r => fmtQAR(r.credit_limit),
    },
    {
      key: 'payment_terms', header: lang === 'ar' ? 'شروط الدفع' : 'Payment Terms', align: 'right', sortable: true,
      render: r => `${r.payment_terms ?? 30}d`,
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
        <DataTable data={filtered} columns={columns} keyField="id"
          loading={loading} emptyMessage={t('common.noData', lang)}
          onRowClick={openEdit} stickyHeader defaultPageSize={25} exportFilename="customers" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={editing.id ? t('common.edit', lang) : t('customers.add', lang)}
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
          <FormField label={t('customers.nameEn', lang)} required value={editing.name ?? ''}
            onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} />
          <FormField label={t('customers.nameAr', lang)} value={editing.name_ar ?? ''}
            onChange={e => setEditing(p => ({ ...p, name_ar: e.target.value }))} />
          <FormField label={t('customers.phone', lang)} type="tel" value={editing.phone ?? ''}
            onChange={e => setEditing(p => ({ ...p, phone: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} type="email" value={editing.email ?? ''}
            onChange={e => setEditing(p => ({ ...p, email: e.target.value }))} />
          <FormField label={t('customers.city', lang)} value={editing.city ?? ''}
            onChange={e => setEditing(p => ({ ...p, city: e.target.value }))} />
          <FormField label={t('customers.creditLimit', lang)} type="number" min="0" step="100" value={editing.credit_limit ?? 0}
            onChange={e => setEditing(p => ({ ...p, credit_limit: parseFloat(e.target.value) || 0 }))} />
          <FormField label={lang === 'ar' ? 'شروط الدفع (أيام)' : 'Payment Terms (days)'} type="number" min="0" value={editing.payment_terms ?? 30}
            onChange={e => setEditing(p => ({ ...p, payment_terms: parseInt(e.target.value) || 30 }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
