import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchSuppliers, upsertSupplier } from '../../api/suppliers';
import type { Supplier } from '../../api/types';

export function SupplierList() {
  const { lang, isAr } = useLang();
  const { employee, hasPermission } = useAuth();
  const canDelete = !!employee?.roles.some(r=>r==='owner'||r==='admin') && hasPermission('procurement','edit');
  const [deleteIds,setDeleteIds] = useState<string[]>([]);
  const [selected,setSelected] = useState<Set<string>>(new Set());
  const [deleting,setDeleting] = useState(false);
  const [rows, setRows] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Supplier>>({});
  const [saving, setSaving] = useState(false);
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
    if (!canDelete || !deleteIds.length || deleting) return;
    setDeleting(true);setMsg('');
    try {
      const {data,error} = await supabase.from('suppliers').delete().in('id',deleteIds).select('id');
      if(error) throw error;
      if(data?.length!==deleteIds.length) throw new Error(isAr?'تم منع حذف بعض الموردين بالصلاحيات. يرجى مراجعة القائمة.':'Permissions blocked some deletions. Review the list.');
      setDeleteIds([]);setSelected(new Set());
    } catch(e:any) {setMsg(e.code==='23503'?(isAr?'لا يمكن حذف مورد مرتبط بعملية شراء أو فاتورة.':'A supplier linked to a purchase or invoice cannot be deleted.'):(e.message??String(e))); }
    finally {setDeleting(false);load();}
  };
  const columns: Column<Supplier>[] = [
    { key: 'supplier_number', header: t('suppliers.code', lang), sortable: true },
    {
      key: 'name', header: t('suppliers.nameEn', lang), sortable: true,
      render: r => isAr ? (r.name_ar || r.name) : r.name,
    },
    { key: 'phone', header: t('customers.phone', lang), render: r => r.phone ?? '—' },
    { key: 'currency', header: t('suppliers.currency', lang) },
    { key: 'payment_terms', header: t('suppliers.paymentTerms', lang), align: 'right' },
    ...(canDelete ? [{key:'actions',header:isAr?'الإجراءات':'Actions',hideable:false,render:(r:Supplier)=><button type="button" title={isAr?'حذف':'Delete'} onClick={e=>{e.stopPropagation();setDeleteIds([r.id]);}} className="p-2 rounded text-red-700 hover:bg-red-50"><Trash2 size={16}/></button>}] : []),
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
          onRowClick={r => { setEditing(r as unknown as Supplier); setDrawerOpen(true); }} stickyHeader
          defaultPageSize={25} exportFilename="suppliers" lang={lang} selectedKeys={selected} onSelectionChange={setSelected} renderBulkActions={canDelete?keys=><button type="button" onClick={()=>setDeleteIds([...keys])} className="text-red-700 font-medium inline-flex items-center gap-1"><Trash2 size={16}/>{isAr?'حذف المحدد':'Delete selected'}</button>:undefined} />
      </div>

      <ConfirmDialog open={deleteIds.length>0} onClose={()=>setDeleteIds([])} onConfirm={handleDelete} loading={deleting} title={isAr?'حذف الموردين':'Delete suppliers'} message={isAr?`حذف ${deleteIds.length} مورد نهائيًا؟ المورد المرتبط بمشتريات أو فاتورة محمي.`:`Delete ${deleteIds.length} supplier(s) permanently? Suppliers linked to purchases or invoices are protected.`} confirmLabel={isAr?'حذف':'Delete'} />
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={editing.id ? t('common.edit', lang) : t('suppliers.add', lang)}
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
          {msg && <p role="alert" className="text-sm text-red-700">{msg}</p>}
          <FormField label={t('suppliers.nameEn', lang)} required value={editing.name ?? ''}
            onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'الاسم (عربي)' : 'Name (AR)'} value={editing.name_ar ?? ''}
            onChange={e => setEditing(p => ({ ...p, name_ar: e.target.value }))} />
          <FormField label={isAr ? 'الشخص المسؤول' : 'Contact person'} value={editing.contact_name ?? ''} onChange={e => setEditing(p => ({ ...p, contact_name: e.target.value }))} />
          <FormField label={isAr ? 'الدولة' : 'Country'} value={editing.country ?? ''} onChange={e => setEditing(p => ({ ...p, country: e.target.value }))} />
          <FormField label={t('customers.phone', lang)} value={editing.phone ?? ''}
            onChange={e => setEditing(p => ({ ...p, phone: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} type="email" value={editing.email ?? ''}
            onChange={e => setEditing(p => ({ ...p, email: e.target.value }))} />
          <FormField as="select" label={t('suppliers.currency', lang)}
            value={editing.currency ?? 'USD'} onChange={e => setEditing(p => ({ ...p, currency: e.target.value as any }))}>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="QAR">QAR</option>
          </FormField>
          <FormField label={t('suppliers.paymentTerms', lang)} type="number" min="0" value={editing.payment_terms ?? 30}
            onChange={e => setEditing(p => ({ ...p, payment_terms: e.target.value === '' ? 30 : Math.max(0, parseInt(e.target.value, 10)) }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
