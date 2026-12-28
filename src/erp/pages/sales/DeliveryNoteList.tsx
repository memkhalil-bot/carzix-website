import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, Truck, Printer, CheckCircle2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchDeliveryNotes, createDeliveryNote, dispatchDeliveryNote, confirmDeliveryPod } from '../../api/sales';
import { fetchCustomers } from '../../api/customers';
import { fetchAllVariants } from '../../api/products';
import { fetchWarehouses } from '../../api/procurement';
import type { DeliveryNote } from '../../api/types';
import { fmtDate, todayISO } from '../../lib/format';
import { printDeliveryNote } from '../../lib/vouchers';
import { getCompanyDisplayName } from '../../api/settings';

export function DeliveryNoteList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<DeliveryNote[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string; name_ar: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<DeliveryNote | null>(null);
  const [form, setForm] = useState({ customer_id: '', warehouse_id: '', delivery_date: todayISO(), notes: '' });
  const [items, setItems] = useState<{ variant_id: string; quantity: number }[]>([{ variant_id: '', quantity: 1 }]);
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [podTarget, setPodTarget] = useState<DeliveryNote | null>(null);
  const [podReceivedBy, setPodReceivedBy] = useState('');
  const [podNotes, setPodNotes] = useState('');
  const [confirmingPod, setConfirmingPod] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([fetchDeliveryNotes(), fetchCustomers(), fetchAllVariants(), fetchWarehouses()])
      .then(([dn, c, v, wh]) => { setRows(dn); setCustomers(c); setVariants(v); setWarehouses(wh); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    const rr = r as any;
    if (q && !rr.dn_number?.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.dispatch_date < dateFrom) return false;
    if (dateTo && r.dispatch_date > dateTo) return false;
    return true;
  });

  const handleCreate = async () => {
    if (!form.customer_id) return;
    const validItems = items.filter(i => i.variant_id && i.quantity > 0);
    if (!validItems.length) return;
    setSaving(true);
    const customerRec = customers.find(c => c.id === form.customer_id);
    const customerName = customerRec ? (isAr ? customerRec.name_ar || customerRec.name : customerRec.name) : '';
    try {
      const warehouseId = form.warehouse_id || warehouses[0]?.id || '';
      await createDeliveryNote({
        customer_id: form.customer_id,
        customer_name: customerName,
        dispatch_date: form.delivery_date,
        warehouse_id: warehouseId,
        notes: form.notes || undefined,
        items: validItems.map(i => {
          const v = variants.find(vr => vr.id === i.variant_id);
          return { variant_id: i.variant_id, description: v ? (isAr ? v.products?.name_ar || v.products?.name : v.products?.name) || '' : '', quantity_ordered: i.quantity, quantity_dispatched: i.quantity };
        }),
      });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleDispatch = async () => {
    if (!dispatchTarget) return;
    setSaving(true);
    try {
      await dispatchDeliveryNote(dispatchTarget.id);
      setDispatchTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleConfirmPod = async () => {
    if (!podTarget) return;
    setConfirmingPod(true);
    try {
      await confirmDeliveryPod({ dnId: podTarget.id, receivedBy: podReceivedBy || undefined, notes: podNotes || undefined });
      setPodTarget(null);
      setPodReceivedBy('');
      setPodNotes('');
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setConfirmingPod(false); }
  };

  const columns: Column<DeliveryNote>[] = [
    { key: 'id', header: lang === 'ar' ? 'رقم التسليم' : 'DN #', sortable: false, render: r => (r as any).dn_number || '—' },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'dispatch_date', header: lang === 'ar' ? 'تاريخ التسليم' : 'Delivery Date', render: r => fmtDate(r.dispatch_date) },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    {
      key: 'notes', header: t('common.actions', lang),
      render: r => (
        <div className="flex gap-2 items-center">
          {r.status === 'draft' && (
            <button onClick={e => { e.stopPropagation(); setDispatchTarget(r); }}
              className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline">
              <Truck size={12} />{lang === 'ar' ? 'إرسال' : 'Dispatch'}
            </button>
          )}
          {r.status === 'dispatched' && (
            <button onClick={e => { e.stopPropagation(); setPodReceivedBy(''); setPodNotes(''); setPodTarget(r); }}
              className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline">
              <CheckCircle2 size={12} />{lang === 'ar' ? 'تأكيد التسليم' : 'Confirm Delivery'}
            </button>
          )}
          <button
            onClick={e => {
              e.stopPropagation();
              const rr = r as any;
              printDeliveryNote({
                number: rr.dn_number || r.id,
                date: rr.dispatch_date || '',
                customerName: isAr
                  ? (r.customers as any)?.name_ar || (r.customers as any)?.name || '—'
                  : (r.customers as any)?.name || '—',
                customerAddress: (r as any).shipping_address || null,
                salesOrderNumber: (r as any).sales_orders?.order_number || r.order_id || null,
                driverName: (r as any).driver_name || null,
                vehicleRef: (r as any).vehicle_ref || null,
                items: ((r as any).delivery_note_items || []).map((i: any) => ({
                  sku: i.product_variants?.sku || '—',
                  name: isAr ? i.product_variants?.products?.name_ar || i.product_variants?.products?.name || '—'
                             : i.product_variants?.products?.name || '—',
                  size: i.product_variants?.size ?? '',
                  quantity: i.quantity_dispatched,
                  unit: lang === 'ar' ? 'وحدة' : 'pcs',
                })),
                notes: r.notes || null,
                companyName: getCompanyDisplayName(null, lang),
              });
            }}
            className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-900 dark:hover:text-gray-100"
            title={lang === 'ar' ? 'طباعة' : 'Print'}
          >
            <Printer size={12} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <Shell title={lang === 'ar' ? 'مذكرات التسليم' : 'Delivery Notes'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="dispatched">{isAr ? 'مُرسلة' : 'Dispatched'}</option>
              <option value="delivered">{isAr ? 'مُسلَّمة' : 'Delivered'}</option>
              <option value="cancelled">{isAr ? 'ملغاة' : 'Cancelled'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ customer_id: '', warehouse_id: '', delivery_date: todayISO(), notes: '' }); setItems([{ variant_id: '', quantity: 1 }]); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'مذكرة تسليم جديدة' : 'New Delivery Note'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="delivery-notes" lang={lang} onRowClick={(row: any) => navigate(`/erp/sales/delivery-notes/${row.id}`)} />
      </div>

      <ConfirmDialog open={!!dispatchTarget} onClose={() => setDispatchTarget(null)} onConfirm={handleDispatch} loading={saving}
        title={lang === 'ar' ? 'تأكيد الإرسال' : 'Confirm Dispatch'}
        message={lang === 'ar' ? `إرسال مذكرة ${(dispatchTarget as any)?.dn_number}؟ سيتم خصم المخزون.` : `Dispatch ${(dispatchTarget as any)?.dn_number}? Inventory will be deducted.`} />

      <Drawer open={!!podTarget} onClose={() => setPodTarget(null)}
        title={lang === 'ar' ? 'تأكيد التسليم (إيصال الاستلام)' : 'Confirm Delivery (Proof of Delivery)'} width="w-[420px]"
        footer={<>
          <button onClick={() => setPodTarget(null)}
            className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">
            {t('common.cancel', lang)}
          </button>
          <button onClick={handleConfirmPod} disabled={confirmingPod}
            className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
            {confirmingPod ? t('common.loading', lang) : (lang === 'ar' ? 'تأكيد التسليم' : 'Confirm Delivery')}
          </button>
        </>}>
        <div className="space-y-4">
          <p className="text-sm text-erp-muted">
            {lang === 'ar'
              ? `تأكيد تسليم المذكرة ${(podTarget as any)?.dn_number}.`
              : `Confirm delivery of note ${(podTarget as any)?.dn_number}.`}
          </p>
          <FormField as="custom" label={lang === 'ar' ? 'اسم المستلم' : 'Received By'}>
            <input type="text" value={podReceivedBy} onChange={e => setPodReceivedBy(e.target.value)}
              placeholder={lang === 'ar' ? 'اختياري' : 'Optional'}
              className="w-full border border-erp-border dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </FormField>
          <FormField as="custom" label={lang === 'ar' ? 'ملاحظات التسليم' : 'Delivery Notes'}>
            <textarea value={podNotes} onChange={e => setPodNotes(e.target.value)} rows={3}
              placeholder={lang === 'ar' ? 'اختياري' : 'Optional'}
              className="w-full border border-erp-border dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none" />
          </FormField>
        </div>
      </Drawer>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'مذكرة تسليم جديدة' : 'New Delivery Note'} width="w-[560px]"
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={lang === 'ar' ? 'تاريخ التسليم' : 'Delivery Date'} type="date" value={form.delivery_date} onChange={e => setForm(p => ({ ...p, delivery_date: e.target.value }))} />
            <FormField as="select" label={isAr ? 'المستودع' : 'Warehouse'} value={form.warehouse_id} onChange={e => setForm(p => ({ ...p, warehouse_id: e.target.value }))}>
              <option value="">{isAr ? '— الافتراضي —' : '— Default —'}</option>
              {warehouses.map(w => <option key={w.id} value={w.id}>{isAr ? w.name_ar || w.name : w.name}</option>)}
            </FormField>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف' : 'Items'}</p>
              <button onClick={() => setItems(p => [...p, { variant_id: '', quantity: 1 }])} className="text-xs text-erp-primary hover:underline">+</button>
            </div>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-[1fr_80px_24px] gap-1.5 items-center text-xs mb-1.5">
                <select value={item.variant_id} onChange={e => setItems(p => p.map((l, idx) => idx === i ? { ...l, variant_id: e.target.value } : l))}
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5">
                  <option value="">—</option>
                  {variants.map(v => { const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name; return <option key={v.id} value={v.id}>{name} {v.size}</option>; })}
                </select>
                <input type="number" min="1" value={item.quantity} onChange={e => setItems(p => p.map((l, idx) => idx === i ? { ...l, quantity: parseInt(e.target.value) || 1 } : l))}
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                <button onClick={() => setItems(p => p.filter((_, idx) => idx !== i))} className="text-gray-400 hover:text-red-500">×</button>
              </div>
            ))}
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
