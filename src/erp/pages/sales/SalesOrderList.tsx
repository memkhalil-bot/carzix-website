import { useEffect, useState } from 'react';
import { Plus, Package } from 'lucide-react';
import { calculateCartonPolicy } from '../../lib/cartonDiscount';
import { CartonDiscountControl } from '../../components/ui/CartonDiscountControl';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchSalesOrders, fetchSalesOrder, createSalesDocumentDraft } from '../../api/sales';
import { reserveStock } from '../../api/inventory';
import { fetchCustomers } from '../../api/customers';
import { fetchAllVariants, fetchAllPrices, fetchPriceTiers } from '../../api/products';
import type { SalesOrder } from '../../api/types';
import { customerPriceTier, effectiveQarPrice, validSaleLine, type DatedPrice } from '../../lib/salesPricing';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

interface LineItem { variant_id: string; quantity_ordered: number; unit_price: number; discount_pct: number; }

const DEFAULT_WAREHOUSE = '00000000-0000-0000-0001-000000000001';

export function SalesOrderList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<SalesOrder[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [prices,setPrices]=useState<DatedPrice[]>([]);
  const [tiers,setTiers]=useState<Awaited<ReturnType<typeof fetchPriceTiers>>>([]);
  const [pricingLoading,setPricingLoading]=useState(false);
  const [pricingError,setPricingError]=useState(false);
  const loadPricing=()=>{setPricingLoading(true);setPricingError(false);setPrices([]);setTiers([]);return Promise.all([fetchAllPrices(),fetchPriceTiers()]).then(([p,t])=>{setPrices(p as DatedPrice[]);setTiers(t);}).catch(()=>setPricingError(true)).finally(()=>setPricingLoading(false));};
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reserveTarget, setReserveTarget] = useState<SalesOrder | null>(null);
  const [form, setForm] = useState({ customer_id: '', order_date: todayISO(), required_date: '', notes: '' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity_ordered: 1, unit_price: 0, discount_pct: 0 }]);
  const [quantityPolicy,setQuantityPolicy]=useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchSalesOrders(), fetchCustomers(), fetchAllVariants()])
      .then(([so, c, v]) => { setRows(so); setCustomers(c); setVariants(v); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.order_number?.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.created_at.slice(0,10) < dateFrom) return false;
    if (dateTo && r.created_at.slice(0,10) > dateTo) return false;
    return true;
  });

  const customer=customers.find(c=>c.id===form.customer_id);
  const tier=customerPriceTier(customer,tiers);
  const wholesale=tier?.name.toLowerCase()==='wholesale';
  const cartonPolicy=calculateCartonPolicy(items.map(i=>({variant_id:i.variant_id,quantity:i.quantity_ordered})),variants);
  const policyInvalid=quantityPolicy&&(!wholesale||!cartonPolicy.ready||cartonPolicy.cartons>50);
  const effectiveDiscount=(discount:number)=>quantityPolicy?(cartonPolicy.tier?.discount??0):discount;
  const pricedItems=items.map(i=>({...i,discount_pct:effectiveDiscount(i.discount_pct),unit_price:effectiveQarPrice(prices,i.variant_id,tier?.id)??0}));
  const missingPrice=pricedItems.some(i=>i.variant_id&&i.unit_price<=0);
  const validDraft=!policyInvalid&&(!form.required_date||form.required_date>=form.order_date)&&!!form.customer_id&&!!tier&&!pricingLoading&&!pricingError&&pricedItems.length>0&&pricedItems.length<=100&&pricedItems.every(i=>i.variant_id&&validSaleLine(i.quantity_ordered,i.unit_price,i.discount_pct));
  const lineTotal = (i: LineItem) => i.quantity_ordered * i.unit_price * (1 - i.discount_pct / 100);
  const subtotal = pricedItems.reduce((s, i) => s + lineTotal(i), 0);
  const updateLine = (i: number, patch: Partial<LineItem>) => setItems(p => p.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const addLine = () => setItems(p => [...p, { variant_id: '', quantity_ordered: 1, unit_price: 0, discount_pct: 0 }]);
  const removeLine = (i: number) => setItems(p => p.filter((_, idx) => idx !== i));

  const handleCreate = async () => {
    if(!validDraft||saving){setMsg(isAr?'تحقق من العميل والأسعار المعتمدة والكميات والخصم والتواريخ.':'Check customer, approved prices, quantities, discounts and dates.');return;}
    setSaving(true);
    try {
      await createSalesDocumentDraft({kind:'order',customerId:form.customer_id,quantityPolicy,dueDate:form.required_date,notes:form.notes,items:pricedItems.map(i=>({variant_id:i.variant_id,quantity:i.quantity_ordered,unit_price:i.unit_price,discount_pct:i.discount_pct}))});
      setDrawerOpen(false);
      load();
    } catch (e) { setMsg(e instanceof Error ? e.message : String((e as {message?:string})?.message ?? e)); }
    finally { setSaving(false); }
  };

  const handleReserve = async () => {
    if (!reserveTarget) return;
    setSaving(true);
    try {
      const detail = await fetchSalesOrder(reserveTarget.id);
      const lines = (detail.sales_order_items ?? []) as {id:string;quantity_ordered:number;quantity_reserved:number}[];
      if(!lines.length) throw new Error(isAr?'لا توجد أصناف قابلة للحجز في هذا الطلب.':'No order items available to reserve.');
      for (const line of lines) {
        const remaining=Number(line.quantity_ordered)-Number(line.quantity_reserved??0);
        if(remaining>0) await reserveStock({ orderItemId: line.id, warehouseId: DEFAULT_WAREHOUSE, quantity: remaining });
      }
      setReserveTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<SalesOrder>[] = [
    { key: 'order_number', header: lang === 'ar' ? 'رقم الطلب' : 'Order #', sortable: true, render: r => r.order_number || '—' },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'created_at', header: lang === 'ar' ? 'تاريخ الطلب' : 'Order Date', render: r => fmtDate(r.created_at) },
    { key: 'expected_delivery', header: lang === 'ar' ? 'تاريخ التسليم' : 'Required', render: r => r.expected_delivery ? fmtDate(r.expected_delivery) : '—' },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'total_amount', header: t('common.total', lang), align: 'right', render: r => fmtQAR(r.total_amount || 0) },
    { key: 'id', header: t('common.actions', lang), render: r => r.status === 'confirmed' ? (
      <button onClick={e => { e.stopPropagation(); setReserveTarget(r); }} className="inline-flex items-center gap-1 text-xs text-orange-600 hover:underline">
        <Package size={12} />{lang === 'ar' ? 'حجز المخزون' : 'Reserve Stock'}
      </button>
    ) : null },
  ];

  return (
    <Shell title={lang === 'ar' ? 'أوامر البيع' : 'Sales Orders'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="confirmed">{isAr ? 'مؤكد' : 'Confirmed'}</option>
              <option value="delivered">{isAr ? 'مُسلَّم' : 'Delivered'}</option>
              <option value="cancelled">{isAr ? 'ملغي' : 'Cancelled'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ customer_id: '', order_date: todayISO(), required_date: '', notes: '' }); setItems([{ variant_id: '', quantity_ordered: 1, unit_price: 0, discount_pct: 0 }]); setMsg(''); setQuantityPolicy(false); setDrawerOpen(true); void loadPricing(); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'أمر بيع جديد' : 'New Order'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="sales-orders" lang={lang} />
      </div>

      <ConfirmDialog open={!!reserveTarget} onClose={() => setReserveTarget(null)} onConfirm={handleReserve} loading={saving}
        title={lang === 'ar' ? 'حجز المخزون' : 'Reserve Stock'}
        message={lang === 'ar' ? `هل تريد حجز المخزون لأمر البيع ${reserveTarget?.order_number}؟` : `Reserve stock for order ${reserveTarget?.order_number}?`} />

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'أمر بيع جديد' : 'New Sales Order'} width="w-[600px]"
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving||!validDraft} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          {msg && <p role="alert" className="text-sm text-red-700">{msg}</p>}
          {pricingError && <p role="alert" className="text-red-700 text-sm">{isAr?'تعذر تحميل الأسعار.':'Could not load prices.'} <button type="button" onClick={()=>void loadPricing()} className="underline">{isAr?'إعادة المحاولة':'Retry'}</button></p>}
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.filter(c => c.is_active).map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          {form.customer_id && <div className="rounded-lg border border-erp-border p-2 text-sm">
            <strong>{isAr?'قائمة أسعار العميل: ':'Customer price list: '}</strong>{pricingLoading?'…':tier?(isAr?tier.name_ar||tier.name:tier.name):(isAr?'غير متاحة':'Unavailable')}
            <p className="text-xs mt-1 text-erp-muted">{isAr?'لتغيير القائمة، عدّل العميل في صفحة العملاء. لا يتم استخدام سعر شريحة أخرى تلقائيًا.':'To change the list, edit the customer under Customers. Prices are never taken from another tier automatically.'}</p>
            {missingPrice&&<p role="status" className="text-amber-800 text-xs mt-1">{isAr?'بعض الأصناف بلا سعر معتمد في هذه القائمة. أضف السعر من قائمة الأسعار قبل الحفظ.':'Some items lack an approved price in this list. Add it in Price Lists before saving.'}</p>}
          </div>}
          <div className="grid grid-cols-2 gap-3">
            <FormField label={lang === 'ar' ? 'تاريخ الطلب' : 'Order Date'} type="date" value={form.order_date} disabled />
            <FormField label={lang === 'ar' ? 'تاريخ التسليم المطلوب' : 'Required Date'} type="date" value={form.required_date} onChange={e => setForm(p => ({ ...p, required_date: e.target.value }))} />
          </div>
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2} />
          <CartonDiscountControl isAr={isAr} wholesale={wholesale} enabled={quantityPolicy} onChange={setQuantityPolicy} policy={cartonPolicy}/>
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف' : 'Line Items'}</p>
              <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+</button>
            </div>
            <div className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 text-xs text-erp-muted mb-1"><span>{isAr?'المنتج':'Product'}</span><span className="text-center">{isAr?'الكمية':'Qty'}</span><span className="text-end">{isAr?'السعر':'Price'}</span><span className="text-center">{isAr?'خصم%':'Disc%'}</span><span className="text-end">{isAr?'الإجمالي':'Total'}</span><span /></div>
            {pricedItems.map((item, i) => (
              <div key={i} className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 items-center text-xs mb-1.5">
                <select value={item.variant_id} onChange={e => updateLine(i, { variant_id: e.target.value })}
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5">
                  <option value="">—</option>
                  {variants.map(v => { const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name; return <option key={v.id} value={v.id}>{name} {v.size}</option>; })}
                </select>
                <input type="number" min="1" value={item.quantity_ordered} onChange={e => updateLine(i, { quantity_ordered: parseInt(e.target.value) || 1 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                <input type="number" min="0" step="0.01" value={item.unit_price||''} readOnly placeholder={isAr?'غير مسعر':'No price'} aria-label={isAr?'السعر من القائمة':'Price from list'} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-end" />
                <input type="number" min="0" max="100" step="0.1" value={item.discount_pct} readOnly={quantityPolicy} onChange={e => updateLine(i, { discount_pct: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                <span className="text-end font-medium tabular-nums">{item.unit_price>0?fmtQAR(lineTotal(item)):'—'}</span>
                <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500">×</button>
              </div>
            ))}
            <div className="flex justify-between text-sm font-semibold mt-2 pt-2 border-t border-gray-100 dark:border-gray-700">
              <span>{t('common.total', lang)}</span><span>{fmtQAR(subtotal)}</span>
            </div>
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
