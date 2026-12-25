import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { useAuth } from '../../contexts/AuthContext';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchCustomers, upsertCustomer, savePrimaryContact, deleteCustomersSafely, checkCustomerLinks, forceDeleteCustomer, type CustomerLinkCounts } from '../../api/customers';
import { fetchPriceTiers } from '../../api/products';
import type { Customer, PriceTier } from '../../api/types';
import { fmtQAR } from '../../lib/format';

export function CustomerList() {
  const { lang, isAr } = useLang();
  const {employee,hasPermission}=useAuth();
  const canEdit=hasPermission('sales','edit');
  const canDelete=!!employee?.roles.some(r=>r==='owner'||r==='admin')&&hasPermission('sales','delete')&&canEdit;
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const [deleteIds,setDeleteIds]=useState<string[]>([]);
  const [linkInfo,setLinkInfo]=useState<CustomerLinkCounts|null>(null);
  const [linkChecking,setLinkChecking]=useState(false);
  const [forceId,setForceId]=useState<string|null>(null);
  const [tiers, setTiers] = useState<PriceTier[]>([]);
  const [contactName, setContactName] = useState('');
  const [contactId, setContactId] = useState<string>();
  const [rows, setRows] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Customer>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchCustomers(), fetchPriceTiers()]).then(([customers, prices]) => { setRows(customers); setTiers(prices); }).catch(e => setMsg(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.name.toLowerCase().includes(q) || r.name_ar?.toLowerCase().includes(q) || r.customer_number.toLowerCase().includes(q);
  });

  const openNew = () => { setMsg(''); setContactName(''); setContactId(undefined); setEditing({ credit_limit: 0, payment_terms: 30, type: 'business', is_active: true }); setDrawerOpen(true); };
  const openEdit = (r: Customer) => { const primary = r.customer_contacts?.find(x => x.is_primary); setContactName(primary?.full_name ?? ''); setContactId(primary?.id); setMsg(''); setEditing(r); setDrawerOpen(true); };

  const handleSave = async () => {
    if (!editing.name) return;
    setSaving(true);
    try {
      const saved = await upsertCustomer(editing);
      setEditing(saved);
      if (contactName.trim()) await savePrimaryContact(saved.id, contactName, saved.phone, contactId);
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  // Single-customer delete: check links first, then show details
  const requestDelete = async (id: string) => {
    if (!canDelete) return;
    setMsg('');
    if (deleteIds.length > 1) { setDeleteIds([id]); return; } // bulk path handled separately
    setLinkChecking(true);
    try {
      const links = await checkCustomerLinks(id);
      setLinkInfo(links);
      setDeleteIds([id]);
    } catch { setDeleteIds([id]); setLinkInfo(null); }
    finally { setLinkChecking(false); }
  };

  const handleDelete = async () => {
    if (!canDelete || !deleteIds.length || saving) return;
    setSaving(true); setMsg('');
    try {
      await deleteCustomersSafely(deleteIds);
      setDeleteIds([]); setLinkInfo(null); setSelected(new Set()); load();
    } catch (e) {
      const message = String((e as {message?:string})?.message ?? e);
      if (message.includes('CUSTOMER_HAS_HISTORY') || message.includes('foreign key')) {
        // If single customer and no financial records, offer force delete
        if (deleteIds.length === 1 && linkInfo && !linkInfo.hasFinancial) {
          setForceId(deleteIds[0]);
        } else {
          setMsg(isAr ? 'لا يمكن حذف عميل له سجلات مالية مرتبطة. يرجى مراجعة الفواتير والطلبات أولاً.' : 'Cannot delete a customer with linked financial records. Please review their invoices and orders first.');
        }
        setDeleteIds([]);
      } else {
        setMsg(message);
        setDeleteIds([]);
      }
    } finally { setSaving(false); }
  };

  const handleForceDelete = async () => {
    if (!forceId || saving) return;
    setSaving(true); setMsg('');
    try {
      await forceDeleteCustomer(forceId);
      setForceId(null); setLinkInfo(null); setSelected(new Set()); load();
    } catch (e: any) {
      setMsg(e.message === 'CUSTOMER_HAS_FINANCIAL_RECORDS'
        ? (isAr ? 'لا يمكن الحذف: يوجد سجلات مالية مرتبطة بهذا العميل.' : 'Cannot delete: this customer has linked financial records.')
        : String(e.message ?? e));
      setForceId(null);
    } finally { setSaving(false); }
  };
  const columns: Column<Customer>[] = [
    { key: 'customer_number', header: t('customers.code', lang), sortable: true },
    {
      key: 'name', header: t('customers.nameEn', lang), sortable: true,
      render: r => isAr ? (r.name_ar || r.name) : r.name,
    },
    { key: 'phone', header: t('customers.phone', lang), render: r => r.phone ?? '—' },
    { key: 'customer_contacts', header: isAr ? 'المسؤول' : 'Contact person', render: r => r.customer_contacts?.find(x => x.is_primary)?.full_name ?? '—' },
    { key: 'city', header: isAr?'المدينة':'City', render:r=>r.city||'—' },
    { key: 'price_tier_id', header: isAr?'قائمة الأسعار':'Price list', render:r=>{const tier=tiers.find(t=>t.id===(r.price_tier_id||tiers.find(t=>t.is_default&&t.is_active!==false)?.id));return tier?(isAr?tier.name_ar||tier.name:tier.name):'—';} },
    { key: 'address_line1', header: isAr ? 'العنوان' : 'Address', render: r => r.address_line1 ?? '—' },
    {
      key: 'credit_limit', header: t('customers.creditLimit', lang), align: 'right', sortable: true,
      render: r => fmtQAR(r.credit_limit),
    },
    {
      key: 'payment_terms', header: lang === 'ar' ? 'شروط الدفع (أيام)' : 'Payment Terms (days)', align: 'right',
      render: r => String(r.payment_terms ?? 30),
    },
    {key:'actions',header:t('common.actions',lang),hideable:false,render:r=><div className="flex items-center gap-3">
      {canEdit&&<button type="button" onClick={e=>{e.stopPropagation();openEdit(r);}} className="inline-flex items-center gap-1 text-erp-primary text-xs"><Pencil size={14}/>{isAr?'تعديل':'Edit'}</button>}
      {canDelete&&<button type="button" disabled={linkChecking} onClick={e=>{e.stopPropagation();void requestDelete(r.id);}} className="inline-flex items-center gap-1 text-red-700 text-xs disabled:opacity-50"><Trash2 size={14}/>{isAr?'حذف':'Delete'}</button>}
    </div>},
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
          onRowClick={canEdit?openEdit:undefined} selectedKeys={selected} onSelectionChange={setSelected}
          renderBulkActions={canDelete?(keys)=> <button onClick={()=>setDeleteIds([...keys])} className="inline-flex items-center gap-1 text-red-700 text-sm"><Trash2 size={14}/>{isAr?'حذف المحدد':'Delete selected'}</button>:undefined} stickyHeader defaultPageSize={25} exportFilename="customers" lang={lang} />
      </div>

      {/* Normal delete confirm — shows link breakdown for single customer */}
      <ConfirmDialog
        open={deleteIds.length > 0}
        onClose={() => { setDeleteIds([]); setLinkInfo(null); }}
        onConfirm={handleDelete}
        loading={saving}
        title={isAr ? 'حذف العميل' : 'Delete customer'}
        message={
          deleteIds.length === 1 && linkInfo && linkInfo.hasFinancial
            ? (isAr
                ? `⚠️ لا يمكن حذف هذا العميل لوجود سجلات مالية مرتبطة:\n• فواتير: ${linkInfo.invoices}\n• طلبات: ${linkInfo.orders}\n• مذكرات: ${linkInfo.credits + linkInfo.returns}\n\nيجب حذف هذه السجلات أولاً قبل حذف العميل.`
                : `⚠️ This customer cannot be deleted due to linked financial records:\n• Invoices: ${linkInfo.invoices}\n• Orders: ${linkInfo.orders}\n• Credit/returns: ${linkInfo.credits + linkInfo.returns}\n\nPlease resolve these records first.`)
            : deleteIds.length === 1 && linkInfo && (linkInfo.quotations > 0 || linkInfo.visits > 0)
            ? (isAr
                ? `سيتم حذف هذا العميل مع ${linkInfo.quotations > 0 ? `${linkInfo.quotations} عرض سعر` : ''}${linkInfo.quotations > 0 && linkInfo.visits > 0 ? ' و' : ''}${linkInfo.visits > 0 ? ` ${linkInfo.visits} زيارة` : ''}. هل تريد المتابعة؟`
                : `This customer has ${linkInfo.quotations > 0 ? `${linkInfo.quotations} quotation(s)` : ''}${linkInfo.quotations > 0 && linkInfo.visits > 0 ? ' and ' : ''}${linkInfo.visits > 0 ? `${linkInfo.visits} visit(s)` : ''}. Continue with deletion?`)
            : isAr
            ? `حذف ${deleteIds.length > 1 ? `${deleteIds.length} عملاء` : 'هذا العميل'} نهائياً؟`
            : `Permanently delete ${deleteIds.length > 1 ? `${deleteIds.length} customers` : 'this customer'}?`
        }
      />

      {/* Force-delete confirm — only reaches here for non-financial linked records */}
      <ConfirmDialog
        open={!!forceId}
        onClose={() => setForceId(null)}
        onConfirm={handleForceDelete}
        loading={saving}
        title={isAr ? '⚠️ تأكيد الحذف النهائي' : '⚠️ Confirm force delete'}
        message={
          isAr
            ? `هذا الإجراء لا يمكن التراجع عنه. سيتم حذف العميل مع جميع عروض أسعاره وزياراته بشكل نهائي.\n\nهل أنت متأكد تماماً؟`
            : `This action cannot be undone. The customer and all their quotations and visits will be permanently deleted.\n\nAre you absolutely sure?`
        }
      />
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
          {msg && <p role="alert" className="text-sm text-red-700">{msg}</p>}
          <FormField label={t('customers.nameEn', lang)} required value={editing.name ?? ''}
            onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} />
          <FormField label={t('customers.nameAr', lang)} value={editing.name_ar ?? ''}
            onChange={e => setEditing(p => ({ ...p, name_ar: e.target.value }))} />
          <FormField label={t('customers.phone', lang)} type="tel" value={editing.phone ?? ''}
            onChange={e => setEditing(p => ({ ...p, phone: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} type="email" value={editing.email ?? ''}
            onChange={e => setEditing(p => ({ ...p, email: e.target.value }))} />
          <FormField label={isAr ? 'اسم الشخص المسؤول' : 'Contact person'} value={contactName} onChange={e => setContactName(e.target.value)} />
          <FormField label={isAr?'المدينة':'City'} value={editing.city??''} onChange={e=>setEditing(p=>({...p,city:e.target.value}))}/>
          <FormField label={isAr ? 'العنوان / الموقع' : 'Address / location'} value={editing.address_line1 ?? ''} onChange={e => setEditing(p => ({ ...p, address_line1: e.target.value }))} />
          <FormField as="select" label={isAr ? 'قائمة الأسعار' : 'Price list'} value={editing.price_tier_id ?? ''} onChange={e => setEditing(p => ({ ...p, price_tier_id: e.target.value || null }))}>
            <option value="">{isAr ? 'الافتراضية' : 'Default'}</option>
            {tiers.filter(tier => tier.is_active !== false).map(tier => <option key={tier.id} value={tier.id}>{isAr ? tier.name_ar || tier.name : tier.name}</option>)}
          </FormField>
          <FormField label={t('customers.creditLimit', lang)} type="number" min="0" step="100" value={editing.credit_limit ?? 0}
            onChange={e => setEditing(p => ({ ...p, credit_limit: parseFloat(e.target.value) || 0 }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
