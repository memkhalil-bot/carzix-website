import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, CheckCircle, CreditCard, Printer, List } from 'lucide-react';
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
import { fetchSalesInvoices, createSalesDocumentDraft, confirmInvoice, fetchInvoicePrintData } from '../../api/sales';
import { fetchCustomers } from '../../api/customers';
import { fetchAllVariants, fetchAllPrices, fetchPriceTiers } from '../../api/products';
import type { SalesInvoice } from '../../api/types';
import { customerPriceTier, effectiveQarPrice, validSaleLine, type DatedPrice } from '../../lib/salesPricing';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';
import { buildInvoicePrint } from '../../lib/invoicePrint';
import { buildTableHTML } from '../../lib/export';
import { printDocument } from '../../lib/print';
import { fetchCompanySettings, getCompanyDisplayName, type CompanySettings } from '../../api/settings';

interface LineItem { variant_id: string; quantity: number; unit_price: number; discount_pct: number; line_total: number; }

export function SalesInvoiceList() {
  const { lang, isAr } = useLang();
  const [, navigate] = useLocation();
  const [rows, setRows] = useState<SalesInvoice[]>([]);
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
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ customer_id: '', issue_date: todayISO(), due_date: '' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
  const [quantityPolicy,setQuantityPolicy]=useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [printData,setPrintData]=useState<Awaited<ReturnType<typeof fetchInvoicePrintData>>|null>(null);
  const [confirming,setConfirming]=useState(false);
  const [printLoading,setPrintLoading]=useState(false);
  const openInvoicePrint=async(id:string)=>{setPrintLoading(true);setMsg('');try {const [data,settings]=await Promise.all([fetchInvoicePrintData(id),fetchCompanySettings()]);setCompanySettings(settings);if(!data.lines.length)throw new Error(isAr?'لا توجد أصناف محفوظة في الفاتورة.':'No saved invoice items.');setPrintData(data);} catch(e){setMsg(String((e as {message?:string})?.message??e));} finally{setPrintLoading(false);}};

  const load = () => {
    setLoading(true);
    Promise.all([fetchSalesInvoices(), fetchCustomers(), fetchAllVariants(), fetchCompanySettings().catch(() => null)])
      .then(([inv, cust, vars, settings]) => { setRows(inv); setCustomers(cust); setVariants(vars); setCompanySettings(settings as CompanySettings | null); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.invoice_number.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if(statusFilter==='paid'?(r.status!=='confirmed'||Number(r.amount_due)>0):statusFilter==='overdue'?(r.status!=='confirmed'||Number(r.amount_due)<=0||!r.due_date||r.due_date>=todayISO()):statusFilter&&r.status!==statusFilter)return false;
    if (dateFrom && r.issue_date < dateFrom) return false;
    if (dateTo && r.issue_date > dateTo) return false;
    return true;
  });

  const handlePrintList = async () => {
    const companyName = getCompanyDisplayName(companySettings, lang);
    const ar = lang === 'ar';
    const html = buildTableHTML({
      title: ar ? 'قائمة الفواتير' : 'Sales Invoices',
      subtitle: statusFilter ? `${ar ? 'الحالة:' : 'Status:'} ${statusFilter}` : undefined,
      companyName,
      lang,
      headers: [
        ar ? 'رقم الفاتورة' : 'Invoice #',
        ar ? 'العميل' : 'Customer',
        ar ? 'تاريخ الإصدار' : 'Issue Date',
        ar ? 'تاريخ الاستحقاق' : 'Due Date',
        ar ? 'الحالة' : 'Status',
        ar ? 'الإجمالي' : 'Total',
        ar ? 'المستحق' : 'Due',
      ],
      rows: filtered.map(r => {
        const c = r.customers as any;
        return [
          r.invoice_number,
          ar ? c?.name_ar || c?.name || '—' : c?.name || '—',
          fmtDate(r.issue_date),
          fmtDate(r.due_date),
          r.status,
          fmtQAR(r.total_amount),
          fmtQAR(r.amount_due),
        ];
      }),
      totalsRow: ['', '', '', '', ar ? 'الإجمالي' : 'Total', fmtQAR(filtered.reduce((s, r) => s + (r.total_amount ?? 0), 0)), fmtQAR(filtered.reduce((s, r) => s + (r.amount_due ?? 0), 0))],
    });
    printDocument(html, ar ? 'فواتير المبيعات' : 'Sales Invoices', lang);
  };

  const customer=customers.find(c=>c.id===form.customer_id);
  const tier=customerPriceTier(customer,tiers);
  const wholesale=tier?.name.toLowerCase()==='wholesale';
  const cartonPolicy=calculateCartonPolicy(items.map(i=>({variant_id:i.variant_id,quantity:i.quantity})),variants);
  const policyInvalid=quantityPolicy&&(!wholesale||!cartonPolicy.ready||cartonPolicy.cartons>50);
  const effectiveDiscount=(discount:number)=>quantityPolicy?(cartonPolicy.tier?.discount??0):discount;
  const pricedItems=items.map(i=>({...i,discount_pct:effectiveDiscount(i.discount_pct),unit_price:effectiveQarPrice(prices,i.variant_id,tier?.id)??0})).map(i=>({...i,line_total:Math.round(i.quantity*i.unit_price*(1-i.discount_pct/100)*100)/100}));
  const missingPrice=pricedItems.some(i=>i.variant_id&&i.unit_price<=0);
  const validDraft=!policyInvalid&&!!form.customer_id&&!!tier&&!pricingLoading&&!pricingError&&pricedItems.length>0&&pricedItems.length<=100&&pricedItems.every(i=>i.variant_id&&validSaleLine(i.quantity,i.unit_price,i.discount_pct))&&!!form.due_date&&form.due_date>=form.issue_date;
  const calcLine = (item: LineItem): LineItem => {
    const lt = item.quantity * item.unit_price * (1 - item.discount_pct / 100);
    return { ...item, line_total: Math.round(lt * 100) / 100 };
  };
  const updateLine = (i: number, patch: Partial<LineItem>) => {
    setItems(prev => prev.map((l, idx) => idx === i ? calcLine({ ...l, ...patch }) : l));
  };
  const addLine = () => setItems(prev => [...prev, { variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
  const removeLine = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const subtotal = pricedItems.reduce((s, i) => s + i.line_total, 0);

  const handleCreate = async () => {
    if(!validDraft||saving){setMsg(isAr?'تحقق من العميل والأسعار المعتمدة والكميات والخصم والتواريخ.':'Check customer, approved prices, quantities, discounts and dates.');return;}
    setSaving(true);
    try {
      await createSalesDocumentDraft({kind:'invoice',customerId:form.customer_id,quantityPolicy,issueDate:form.issue_date,dueDate:form.due_date,items:pricedItems.map(i=>({variant_id:i.variant_id,quantity:i.quantity,unit_price:i.unit_price,discount_pct:i.discount_pct}))});
      setDrawerOpen(false);
      load();
    } catch (e) { setMsg(e instanceof Error ? e.message : String((e as {message?:string})?.message ?? e)); }
    finally { setSaving(false); }
  };

  const handleConfirm = async (inv: SalesInvoice) => {
    if(confirming)return;
    setConfirming(true);setMsg('');
    try {
      await confirmInvoice(inv.id);
      load();
    } catch (e: any) { setMsg(e.message); } finally {setConfirming(false);}
  };

  const columns: Column<SalesInvoice>[] = [
    { key: 'invoice_number', header: t('sales.invoiceNumber', lang), sortable: true },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'issue_date', header: t('sales.issueDate', lang), render: r => fmtDate(r.issue_date) },
    { key: 'due_date', header: t('sales.dueDate', lang), render: r => fmtDate(r.due_date) },
    { key: 'status', header: t('common.status', lang), render:r=>{const status=r.status==='confirmed'?(Number(r.amount_due)<=0?'paid':r.due_date&&r.due_date<todayISO()?'overdue':Number(r.amount_paid)>0?'partial':'confirmed'):r.status;return <StatusPill status={status} label={t('common.'+status,lang)}/>;} },
    { key: 'total_amount', header: t('common.total', lang), align: 'right', sortable: true, render: r => fmtQAR(r.total_amount) },
    { key: 'amount_due', header: t('sales.amountDue', lang), align: 'right', render: r => <span className={r.amount_due > 0 ? 'text-orange-600 dark:text-orange-400 font-semibold' : ''}>{fmtQAR(r.amount_due)}</span> },
    { key: 'id', header: t('common.actions', lang), render: r => (
      <div className="flex gap-2 items-center">
        {r.status === 'draft' && <button disabled={confirming} onClick={e => { e.stopPropagation(); handleConfirm(r); }} className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline"><CheckCircle size={12} />{t('sales.confirmInvoice', lang)}</button>}
        {r.status === 'confirmed' && r.amount_due > 0 && <a href={'/erp/sales/payments?invoice='+encodeURIComponent(r.id)} className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline"><CreditCard size={12}/>{isAr?'تقديم دفعة':'Submit payment'}</a>}
        <button disabled={printLoading} onClick={e=>{e.stopPropagation();void openInvoicePrint(r.id);}} className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline disabled:opacity-50" title={isAr?'معاينة وطباعة الفاتورة':'Preview and print invoice'}><Printer size={14}/>{isAr?'الفاتورة':'Invoice'}</button>
      </div>
    ) },
  ];

  return (
    <Shell title={t('sales.invoices', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="confirmed">{isAr ? 'مؤكدة' : 'Confirmed'}</option>
              <option value="paid">{isAr ? 'مدفوعة' : 'Paid'}</option>
              <option value="overdue">{isAr ? 'متأخرة' : 'Overdue'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <button onClick={handlePrintList} title={isAr ? 'طباعة القائمة' : 'Print list'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border dark:border-gray-600 text-erp-muted hover:text-erp-text dark:hover:text-white text-sm">
              <List size={15} /> {isAr ? 'طباعة' : 'Print'}
            </button>
          </div>
          <button onClick={() => { setForm({ customer_id: '', issue_date: todayISO(), due_date: '' }); setItems([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]); setMsg(''); setQuantityPolicy(false); setDrawerOpen(true); void loadPricing(); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('sales.addInvoice', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="sales-invoices" lang={lang} onRowClick={(row: any) => navigate(`/erp/sales/invoices/${row.id}`)} />
      </div>

      <Drawer open={!!printData} onClose={()=>setPrintData(null)} title={isAr?'معاينة الفاتورة':'Invoice preview'} width="w-[600px]" footer={<>
        <button onClick={()=>setPrintData(null)} className="rounded-lg border border-erp-border px-4 py-2 text-sm">{isAr?'إغلاق':'Close'}</button>
        <button disabled={!printData || !companySettings} onClick={()=>{if(printData)printDocument(buildInvoicePrint(printData.invoice,printData.lines,companySettings,lang,printData.payments),isAr?'فاتورة مبيعات':'Sales invoice',lang);}} className="rounded-lg px-4 py-2 bg-erp-primary text-white text-sm">{isAr?'طباعة / PDF':'Print / PDF'}</button>
      </>}>
        {printData&&<div className="space-y-4">
          <div className="font-semibold">{printData.invoice.invoice_number} · {printData.invoice.customer_name}</div>
          <p className="text-sm text-erp-muted">{printData.invoice.status==='draft'?(isAr?'مسودة – ليست فاتورة صادرة':'Draft – not issued'):printData.invoice.status}</p>
          <DataTable data={printData.lines} keyField="id" lang={lang} columns={[
            {key:'description',header:isAr?'الصنف':'Item',render:r=>isAr?r.description_ar||r.description:r.description},
            {key:'quantity',header:isAr?'الكمية':'Qty'},
            {key:'line_total',header:isAr?'المبلغ':'Amount',render:r=>printData.invoice.currency+' '+Number(r.line_total).toFixed(2)}
          ]}/>
          <div className="space-y-2 text-sm">
            <p>{isAr?'الإجمالي: ':'Total: '}{printData.invoice.currency} {printData.invoice.total_amount}</p>
            <p>{isAr?'المدفوع: ':'Paid: '}{printData.invoice.currency} {printData.invoice.amount_paid}</p>
            <p className="font-semibold">{isAr?'المستحق: ':'Due: '}{printData.invoice.currency} {printData.invoice.amount_due}</p>
          </div>
        </div>}
      </Drawer>
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('sales.addInvoice', lang)} width="w-[600px]"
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
            <FormField label={t('sales.issueDate', lang)} type="date" value={form.issue_date} onChange={e => setForm(p => ({ ...p, issue_date: e.target.value }))} />
            <FormField label={t('sales.dueDate', lang)} type="date" required value={form.due_date} onChange={e => setForm(p => ({ ...p, due_date: e.target.value }))} />
          </div>

          <CartonDiscountControl isAr={isAr} wholesale={wholesale} enabled={quantityPolicy} onChange={setQuantityPolicy} policy={cartonPolicy}/>
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف' : 'Line Items'}</p>
              <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+ {lang === 'ar' ? 'إضافة' : 'Add'}</button>
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 text-xs text-erp-muted mb-1"><span>{isAr?'المنتج':'Product'}</span><span className="text-center">{isAr?'الكمية':'Qty'}</span><span className="text-end">{isAr?'السعر':'Price'}</span><span className="text-center">{isAr?'خصم%':'Disc%'}</span><span className="text-end">{isAr?'الإجمالي':'Total'}</span><span /></div>
            {pricedItems.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 items-center text-xs">
                  <select value={item.variant_id} onChange={e => updateLine(i, { variant_id: e.target.value })}
                    className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5">
                    <option value="">—</option>
                    {variants.map(v => { const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name; return <option key={v.id} value={v.id}>{name} {v.size}</option>; })}
                  </select>
                  <input type="number" min="1" value={item.quantity} onChange={e => updateLine(i, { quantity: parseInt(e.target.value) || 1 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                  <input type="number" min="0" step="0.01" value={item.unit_price||''} readOnly placeholder={isAr?'غير مسعر':'No price'} aria-label={isAr?'السعر من القائمة':'Price from list'} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-end" />
                  <input type="number" min="0" max="100" step="0.1" value={item.discount_pct} readOnly={quantityPolicy} onChange={e => updateLine(i, { discount_pct: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                  <span className="text-end text-gray-700 dark:text-gray-300 font-medium tabular-nums">{item.unit_price>0?fmtQAR(item.line_total):'—'}</span>
                  <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500">×</button>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-gray-100 dark:border-gray-700 pt-3 space-y-1">
            <div className="flex justify-between text-sm text-gray-500"><span>{t('sales.subtotal', lang)}</span><span>{fmtQAR(subtotal)}</span></div>
            <div className="flex justify-between text-sm font-semibold text-gray-900 dark:text-white"><span>{t('common.total', lang)}</span><span>{fmtQAR(subtotal)}</span></div>
          </div>
        </div>
      </Drawer>


    </Shell>
  );
}
