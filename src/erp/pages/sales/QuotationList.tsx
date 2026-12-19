import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { calculateCartonPolicy } from '../../lib/cartonDiscount';
import { CartonDiscountControl } from '../../components/ui/CartonDiscountControl';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchQuotations, createQuotation } from '../../api/sales';
import { fetchCustomers } from '../../api/customers';
import { fetchAllVariants, fetchAllPrices, fetchPriceTiers } from '../../api/products';
import type { Quotation } from '../../api/types';
import { customerPriceTier, effectiveQarPrice, validSaleLine } from '../../lib/salesPricing';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

interface LineItem { variant_id: string; quantity: number; unit_price: number; discount_pct: number; }

export function QuotationList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<Quotation[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [prices,setPrices]=useState<(Awaited<ReturnType<typeof fetchAllPrices>>[number]&{effective_from:string;effective_to:string|null})[]>([]);
  const [tiers,setTiers]=useState<Awaited<ReturnType<typeof fetchPriceTiers>>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ customer_id: '', issue_date: todayISO(), expiry_date: '', notes: '' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0 }]);
  const [quantityPolicy,setQuantityPolicy]=useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchQuotations(), fetchCustomers(), fetchAllVariants()])
      .then(([q, c, v]) => { setRows(q); setCustomers(c); setVariants(v); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  const [pricingError,setPricingError]=useState(false);
  const [pricingLoading,setPricingLoading]=useState(false);
  const loadPricing=()=>{setPricingLoading(true);setPricingError(false);return Promise.all([fetchAllPrices(),fetchPriceTiers()]).then(([p,t])=>{setPrices(p as typeof prices);setTiers(t);}).catch(()=>{setPrices([]);setTiers([]);setPricingError(true);}).finally(()=>setPricingLoading(false));};

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    const rr = r as any;
    if (q && !rr.quotation_number?.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && rr.created_at?.slice(0,10) < dateFrom) return false;
    if (dateTo && rr.issue_date > dateTo) return false;
    return true;
  });

  const customer=customers.find(c=>c.id===form.customer_id);
  const tier=customerPriceTier(customer,tiers);
  const wholesale=tier?.name.toLowerCase()==='wholesale';
  const cartonPolicy=calculateCartonPolicy(items.map(i=>({variant_id:i.variant_id,quantity:i.quantity})),variants);
  const policyInvalid=quantityPolicy&&(!wholesale||!cartonPolicy.ready||cartonPolicy.cartons>50);
  const effectiveDiscount=(discount:number)=>quantityPolicy?(cartonPolicy.tier?.discount??0):discount;
  const approvedPrice=(id:string)=>effectiveQarPrice(prices,id,tier?.id);
  const pricedItems = items.map(i=>({...i,discount_pct:effectiveDiscount(i.discount_pct),unit_price:Number(approvedPrice(i.variant_id)??0)}));
  const lineTotal = (i: LineItem) => Math.round(i.quantity * i.unit_price * (1 - i.discount_pct / 100)*100)/100;
  const subtotal = pricedItems.reduce((s, i) => s + lineTotal(i), 0);
  const missingPrice=pricedItems.some(i=>i.variant_id&&i.unit_price<=0);
  const invalidDiscount=pricedItems.some(i=>i.variant_id&&!validSaleLine(i.quantity,i.unit_price,i.discount_pct));

  const updateLine = (i: number, patch: Partial<LineItem>) => setItems(p => p.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const addLine = () => setItems(p => [...p, { variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0 }]);
  const removeLine = (i: number) => setItems(p => p.filter((_, idx) => idx !== i));

  const handleCreate = async () => {
    if (!form.customer_id) return;
    const validItems = pricedItems.filter(i => i.variant_id && i.quantity > 0);
    if (!validItems.length||validItems.length!==items.length||!tier||policyInvalid||missingPrice||invalidDiscount||pricingLoading||pricingError){setMsg(isAr?'أكمل الأصناف والأسعار من قائمة الأسعار وتحقق من نسبة الخصم (0–100%).':'Complete items using the price list and check discounts (0–100%).');return;}
    setSaving(true);
    try {
      await createQuotation({ ...form, quantityPolicy, items: validItems });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<Quotation>[] = [
    { key: 'id', header: t('sales.quotationNumber', lang), sortable: false, render: r => (r as any).quotation_number || '—' },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'issue_date', header: t('sales.issueDate', lang), render: r => fmtDate((r as any).created_at) },
    { key: 'expiry_date', header: lang === 'ar' ? 'تاريخ الانتهاء' : 'Expiry', render: r => (r as any).valid_until ? fmtDate((r as any).valid_until) : '—' },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'total_amount', header: t('common.total', lang), align: 'right', render: r => fmtQAR(r.total_amount || 0) },
  ];

  return (
    <Shell title={t('sales.quotations', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="sent">{isAr ? 'مُرسلة' : 'Sent'}</option>
              <option value="accepted">{isAr ? 'مقبولة' : 'Accepted'}</option>
              <option value="rejected">{isAr ? 'مرفوضة' : 'Rejected'}</option>
              <option value="expired">{isAr ? 'منتهية' : 'Expired'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ customer_id: '', issue_date: todayISO(), expiry_date: '', notes: '' }); setItems([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0 }]); setMsg(''); setQuantityPolicy(false); setDrawerOpen(true); void loadPricing(); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'عرض سعر جديد' : 'New Quotation'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="quotations" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'عرض سعر جديد' : 'New Quotation'} width="w-[600px]"
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving||policyInvalid||pricingLoading||pricingError||!form.customer_id||!tier||!items.length||missingPrice||invalidDiscount||items.some(i=>!i.variant_id||i.quantity<=0)} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          {msg && <p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3 text-sm">{msg}</p>}
          {pricingError && <p role="alert" className="text-red-700 text-sm">{isAr?'تعذر تحميل الأسعار.':'Could not load prices.'} <button type="button" onClick={()=>void loadPricing()} className="underline">{isAr?'إعادة المحاولة':'Retry'}</button></p>}
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.filter(c => c.is_active).map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          {form.customer_id && <div className="rounded-lg border border-erp-border p-2 text-sm">
            <strong>{isAr?'قائمة أسعار العميل: ':'Customer price list: '}</strong>{pricingLoading?'…':tier?(isAr?tier.name_ar||tier.name:tier.name):(isAr?'غير متاحة':'Unavailable')}
            <p className="text-xs mt-1 text-erp-muted">{isAr?'لتغيير القائمة، عدّل العميل في صفحة العملاء. لا يتم استخدام سعر شريحة أخرى تلقائيًا.':'To change the list, edit the customer under Customers. Prices are never taken from another tier automatically.'}</p>
            
          </div>}

          <div className="grid grid-cols-2 gap-3">
            <FormField label={t('sales.issueDate', lang)} type="date" value={form.issue_date} disabled />
            <FormField label={lang === 'ar' ? 'تاريخ الانتهاء' : 'Expiry Date'} type="date" value={form.expiry_date} onChange={e => setForm(p => ({ ...p, expiry_date: e.target.value }))} />
          </div>
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2} />

          <CartonDiscountControl isAr={isAr} wholesale={wholesale} enabled={quantityPolicy} onChange={setQuantityPolicy} policy={cartonPolicy}/>
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف' : 'Line Items'}</p>
              <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+ {lang === 'ar' ? 'إضافة' : 'Add'}</button>
            </div>
            <div className="text-xs grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1 mb-1 text-gray-500 px-0.5">
              <span>{lang === 'ar' ? 'المنتج' : 'Product'}</span>
              <span className="text-center">{lang === 'ar' ? 'الكمية' : 'Qty'}</span>
              <span className="text-end">{lang === 'ar' ? 'السعر' : 'Price'}</span>
              <span className="text-center">{lang === 'ar' ? 'خصم%' : 'Disc%'}</span>
              <span className="text-end">{lang === 'ar' ? 'الإجمالي' : 'Total'}</span>
              <span />
            </div>
            {pricedItems.map((item, i) => (
              <div key={i} className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 items-center text-xs mb-1.5">
                <select value={item.variant_id} onChange={e => updateLine(i, { variant_id: e.target.value })}
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-erp-text dark:text-gray-100 px-2 py-1.5">
                  <option value="">—</option>
                  {variants.map(v => { const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name; return <option key={v.id} value={v.id}>{name} {v.size}</option>; })}
                </select>
                <input type="number" min="1" value={item.quantity} onChange={e => updateLine(i, { quantity: parseInt(e.target.value) || 1 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-erp-text dark:text-gray-100 px-2 py-1.5 text-center" />
                <input type="number" min="0" step="0.01" value={item.unit_price || ""} readOnly placeholder={isAr?"غير مسعر":"No price"} aria-label={isAr?"السعر من القائمة":"Price from list"} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-erp-text dark:text-gray-100 px-2 py-1.5 text-end" />
                <input type="number" min="0" max="100" step="0.01" value={item.discount_pct} readOnly={quantityPolicy} onChange={e => updateLine(i, { discount_pct: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-erp-text dark:text-gray-100 px-2 py-1.5 text-center" />
                <span className="text-end font-medium tabular-nums">{item.unit_price>0?fmtQAR(lineTotal(item)):'—'}</span>
                <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500">×</button>
              </div>
            ))}
            {missingPrice && <p role="status" className="text-sm text-amber-800 bg-amber-50 rounded p-2">{isAr?`لا يوجد سعر معتمد لبعض الأصناف في قائمة ${tier?.name_ar||tier?.name||"العميل"}. أضف السعر واعتمده في قائمة الأسعار أولاً.`:`Some items have no approved price in ${tier?.name||"the customer price list"}. Add and approve the price first.`}</p>}
            <div className="flex justify-between text-sm font-semibold mt-2 pt-2 border-t border-gray-100 dark:border-gray-700">
              <span>{t('common.total', lang)}</span><span>{fmtQAR(subtotal)}</span>
            </div>
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
