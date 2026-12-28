import { useEffect, useState } from 'react';
import { Plus, Printer, Trash2, ArrowRight, Mail, Phone, Link2 } from 'lucide-react';
import { useSearch, useLocation, Link } from 'wouter';
import { useAuth } from '../../contexts/AuthContext';
import { fetchProductRequests } from '../../api/website';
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
import { fetchQuotations, fetchQuotation, createQuotation, deleteQuotation, convertQuotationToOrder } from '../../api/sales';
import { fetchCustomers, upsertCustomer } from '../../api/customers';
import { supabase } from '../../lib/supabase';
import { buildQuotationPrintHtml } from '../../lib/quotationPrint';
import { fetchAllVariants, fetchAllPrices, fetchPriceTiers } from '../../api/products';
import type { Quotation, ProductRequest } from '../../api/types';
import { customerPriceTier, effectiveQarPrice, validSaleLine } from '../../lib/salesPricing';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

interface LineItem { variant_id: string; quantity: number; unit_price: number; discount_pct: number; }

export function QuotationList() {
  const { lang, isAr } = useLang();
  const {hasPermission,employee}=useAuth();
  const canCreate=hasPermission('sales','create')&&hasPermission('sales','edit');
  const canDelete=!!employee?.roles.some(r=>r==='owner'||r==='admin')&&hasPermission('sales','delete');
  const canCreateCustomer=hasPermission('customers','create');
  const queryString=useSearch();
  const [,navigate]=useLocation();
  const query=new URLSearchParams(queryString);
  const requestedId=query.get('request');
  const selectedQuote=query.get('quotation');
  const newQuote=query.get('new')==='1';
  const [sourceRequest,setSourceRequest]=useState<ProductRequest|null>(null);
  const [requestLoading,setRequestLoading]=useState(false);
  const [customerForm,setCustomerForm]=useState({name:'',phone:'',email:'',tier:'',city:''});
  const [addingCustomer,setAddingCustomer]=useState(false);
  const [creatingCustomer,setCreatingCustomer]=useState(false);
  const [success,setSuccess]=useState('');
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
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printing, setPrinting] = useState<string | null>(null);
  const [converting, setConverting] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState<string | null>(null);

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

  const openNew=()=>{setSourceRequest(null);setAddingCustomer(false);setCustomerForm({name:'',phone:'',email:'',tier:'',city:''});setForm({customer_id:'',issue_date:todayISO(),expiry_date:'',notes:''});setItems([{variant_id:'',quantity:1,unit_price:0,discount_pct:0}]);setMsg('');setSuccess('');setQuantityPolicy(false);setDrawerOpen(true);void loadPricing();};
  useEffect(()=>{
    if(!canCreate)return;
    if(!requestedId){setRequestLoading(false);if(newQuote)openNew();return;}
    if(!hasPermission('website','edit'))return;
    let active=true;
    setRequestLoading(true);
    fetchProductRequests(requestedId).then(([r])=>{
      if(!active)return;
      if(!r||r.converted_to_quotation_id||!['new','contacted'].includes(r.status)){setMsg(isAr?'الطلب غير متاح أو سبق إعداد عرض سعر له.':'Request unavailable or already quoted.');return;}
      openNew();setSourceRequest(r);
      setItems([{variant_id:'',quantity:r.quantity??1,unit_price:0,discount_pct:0}]);
      setForm(f=>({...f,notes:[isAr?'طلب الموقع: '+r.request_number:'Website request: '+r.request_number,r.notes].filter(Boolean).join('\n')}));
      setCustomerForm({name:r.company||r.requester_name||'',phone:r.requester_phone||'',email:r.requester_email||'',city:r.city||'',tier:''});
    }).catch(()=>{if(active)setMsg(isAr?'تعذر تحميل طلب الموقع.':'Could not load website request.');}).finally(()=>{if(active)setRequestLoading(false);});
    return()=>{active=false;};
  },[requestedId,newQuote,canCreate]);
  const closeDrawer=()=>{setDrawerOpen(false);setSourceRequest(null);setAddingCustomer(false);if(requestedId||newQuote)navigate('/erp/sales/quotations',{replace:true});};
  const createRequestCustomer=async()=>{
    if(!canCreateCustomer||!customerForm.name.trim()||!customerForm.tier||creatingCustomer)return;
    setCreatingCustomer(true);setMsg('');
    try{
      const c=await upsertCustomer({name:customerForm.name.trim(),phone:customerForm.phone||null,email:customerForm.email||null,city:customerForm.city||null,price_tier_id:customerForm.tier,is_active:true});
      setCustomers(old=>[...old,c]);setForm(f=>({...f,customer_id:c.id}));setAddingCustomer(false);
    }catch(e){setMsg(e instanceof Error?e.message:isAr?'تعذر إضافة العميل':'Could not create customer');}finally{setCreatingCustomer(false);}
  };
  const filtered = rows.filter(r => {
    if(selectedQuote&&r.id!==selectedQuote)return false;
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
    if (!canCreate||!form.customer_id||saving||requestLoading) return;
    const validItems = pricedItems.filter(i => i.variant_id && i.quantity > 0);
    if (!validItems.length||validItems.length!==items.length||!tier||policyInvalid||missingPrice||invalidDiscount||pricingLoading||pricingError){setMsg(isAr?'أكمل الأصناف والأسعار من قائمة الأسعار وتحقق من نسبة الخصم (0–100%).':'Complete items using the price list and check discounts (0–100%).');return;}
    setSaving(true);
    try {
      const id=await createQuotation({ ...form, quantityPolicy, items: validItems,requestId:sourceRequest?.id });
      closeDrawer();
      setSuccess(isAr?'تم حفظ عرض السعر كمسودة.':'Quotation saved as draft.');
      if(id)navigate('/erp/sales/quotations?quotation='+id,{replace:true});
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteId || deleting) return;
    setDeleting(true);
    try {
      await deleteQuotation(deleteId);
      setDeleteId(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
      setDeleteId(null);
    } finally { setDeleting(false); }
  };

  const handlePrint = async (id: string) => {
    if (printing) return;
    setPrinting(id);
    try {
      const [quotationData, settingsRes] = await Promise.all([
        fetchQuotation(id),
        supabase.from('company_settings').select('company_name,company_name_ar,cr_number,phone,email,website,letterhead_url,stamp_url,signature_url').single(),
      ]);
      const company = settingsRes.data ?? null;
      const html = buildQuotationPrintHtml({ quotation: quotationData, company, lang });
      const win = window.open('', '_blank');
      if (win) { win.document.write(html); win.document.close(); }
    } catch (e: any) {
      setMsg(e.message);
    } finally { setPrinting(null); }
  };

  const handleConvertToOrder = async (id: string) => {
    if (converting) return;
    setConverting(id);
    try {
      await convertQuotationToOrder(id);
      load();
      navigate('/erp/sales/orders', { replace: false });
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setConverting(null);
    }
  };

  const columns: Column<Quotation>[] = [
    { key: 'id', header: t('sales.quotationNumber', lang), sortable: false, render: r => (r as any).quotation_number || '—' },
    {
      key: 'customer_id', header: t('sales.customer', lang),
      render: r => {
        const c = r.customers as any;
        const name = isAr ? c?.name_ar || c?.name || '—' : c?.name || '—';
        const inactive = c && c.is_active === false;
        return (
          <span className="flex items-center gap-1.5">
            {name}
            {inactive && <StatusPill status="inactive" lang={lang} />}
          </span>
        );
      },
    },
    { key: 'issue_date', header: t('sales.issueDate', lang), render: r => fmtDate((r as any).created_at) },
    { key: 'expiry_date', header: lang === 'ar' ? 'تاريخ الانتهاء' : 'Expiry', render: r => (r as any).valid_until ? fmtDate((r as any).valid_until) : '—' },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} lang={lang} /> },
    {
      key: 'portal_response', header: isAr ? 'بوابة العميل' : 'Portal',
      render: r => {
        const rr = r as any;
        if (rr.portal_response === 'accepted') return <StatusPill status="portal_accepted" lang={lang} />;
        if (rr.portal_response === 'rejected') return <StatusPill status="portal_rejected" lang={lang} />;
        if (rr.portal_viewed_at) return <StatusPill status="portal_viewed" lang={lang} />;
        return <span className="text-erp-muted text-xs">—</span>;
      },
    },
    { key: 'total_amount', header: t('common.total', lang), align: 'right', render: r => fmtQAR(r.total_amount || 0) },
    { key: 'id', header: t('common.actions', lang), hideable: false, render: r => {
      const cust = customers.find(c => c.id === r.customer_id);
      const rawPhone = (cust as any)?.phone ?? '';
      const cleanPhone = rawPhone.replace(/[\s\-()]/g, '');
      const waUrl = cleanPhone ? `https://wa.me/${cleanPhone.startsWith('+') ? cleanPhone.slice(1) : cleanPhone}` : '';
      const emailAddr = (cust as any)?.email ?? '';
      const qNum = (r as any).quotation_number || '';
      const emailUrl = emailAddr ? `mailto:${emailAddr}?subject=${encodeURIComponent((isAr ? 'عرض سعر ' : 'Quotation ') + qNum)}` : '';
      return (
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={e => { e.stopPropagation(); void handlePrint(r.id); }}
          disabled={printing === r.id}
          className="inline-flex items-center gap-1 text-erp-primary text-xs disabled:opacity-50"
          title={isAr ? 'طباعة' : 'Print'}>
          {printing === r.id
            ? <span className="w-3 h-3 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
            : <Printer size={14} />}
          {isAr ? 'طباعة' : 'Print'}
        </button>
        {waUrl && (
          <a href={waUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-green-700 dark:text-green-400 text-xs"
            title={isAr ? 'إرسال عبر واتساب' : 'Send via WhatsApp'}>
            <Phone size={14} />{isAr ? 'واتساب' : 'WhatsApp'}
          </a>
        )}
        {emailUrl && (
          <a href={emailUrl} onClick={e => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-erp-muted hover:text-erp-primary text-xs"
            title={isAr ? 'إرسال بالبريد' : 'Send by Email'}>
            <Mail size={14} />{isAr ? 'بريد' : 'Email'}
          </a>
        )}
        {canCreate && (['sent', 'accepted', 'draft'].includes(r.status as string)) && (
          <button type="button"
            onClick={e => { e.stopPropagation(); void handleConvertToOrder(r.id); }}
            disabled={converting === r.id}
            className="inline-flex items-center gap-1 text-green-700 dark:text-green-400 text-xs disabled:opacity-50"
            title={isAr ? 'تحويل لأمر بيع' : 'Convert to Sales Order'}>
            {converting === r.id
              ? <span className="w-3 h-3 border-2 border-green-700 border-t-transparent rounded-full animate-spin" />
              : <ArrowRight size={14} />}
            {isAr ? 'أمر بيع' : 'To Order'}
          </button>
        )}
        {(r as any).portal_token && (
          <button type="button"
            onClick={e => {
              e.stopPropagation();
              const link = `${window.location.origin}/portal/${(r as any).portal_token}`;
              navigator.clipboard.writeText(link).then(() => {
                setCopiedPortal(r.id);
                setTimeout(() => setCopiedPortal(id => id === r.id ? null : id), 2000);
              }).catch(() => {});
            }}
            className="inline-flex items-center gap-1 text-erp-muted hover:text-erp-primary text-xs"
            title={isAr ? 'نسخ رابط البوابة' : 'Copy portal link'}>
            <Link2 size={14} />
            {copiedPortal === r.id ? (isAr ? 'تم النسخ!' : 'Copied!') : (isAr ? 'رابط' : 'Link')}
          </button>
        )}
        {canDelete && r.status === 'draft' && (
          <button type="button" onClick={e => { e.stopPropagation(); setDeleteId(r.id); }}
            className="inline-flex items-center gap-1 text-red-700 text-xs">
            <Trash2 size={14} />{isAr ? 'حذف' : 'Delete'}
          </button>
        )}
      </div>
      );
    }},
  ];

  return (
    <Shell title={t('sales.quotations', lang)}>
      <div className="space-y-4">
        {success && <div role="status" className="text-sm text-green-800 bg-green-50 px-4 py-2 rounded-lg">{success}</div>}
        {selectedQuote&&<Link href="/erp/sales/quotations" className="text-erp-primary text-sm underline">{isAr?'عرض كل عروض الأسعار':'View all quotations'}</Link>}
        {requestLoading&&<p role="status">{isAr?'جارٍ تحميل طلب الموقع…':'Loading website request…'}</p>}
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
          {canCreate&&<button onClick={openNew} disabled={requestLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'عرض سعر جديد' : 'New Quotation'}
          </button>}
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="quotations" lang={lang} onRowClick={(row: any) => navigate(`/erp/sales/quotations/${row.id}`)} />
      </div>

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={handleDelete} loading={deleting}
        title={isAr ? 'حذف عرض السعر' : 'Delete Quotation'}
        message={isAr ? 'هل تريد حذف عرض السعر هذا؟ لا يمكن التراجع عن هذا الإجراء.' : 'Delete this quotation? This cannot be undone.'} />

      <Drawer open={drawerOpen} onClose={closeDrawer} title={lang === 'ar' ? 'عرض سعر جديد' : 'New Quotation'} width="w-[600px]"
        footer={<>
          <button onClick={closeDrawer} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={!canCreate||saving||requestLoading||policyInvalid||pricingLoading||pricingError||!form.customer_id||!tier||!items.length||missingPrice||invalidDiscount||items.some(i=>!i.variant_id||i.quantity<=0)} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          {msg && <p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3 text-sm">{msg}</p>}
          {!pricingLoading&&!pricingError&&!prices.some(p=>p.is_approved&&p.currency==='QAR'&&effectiveQarPrice(prices,p.variant_id,p.price_tier_id)!==undefined)&&<div role="status" className="rounded-lg bg-amber-50 text-amber-900 p-3 text-sm">{isAr?'لا توجد أسعار معتمدة وسارية. أضف الأسعار واعتمدها قبل إنشاء العرض.':'No active approved prices. Add and approve prices before creating a quotation.'} <Link href="/erp/products/prices" className="underline font-semibold">{isAr?'فتح قوائم الأسعار':'Open price lists'}</Link></div>}
          {pricingError && <p role="alert" className="text-red-700 text-sm">{isAr?'تعذر تحميل الأسعار.':'Could not load prices.'} <button type="button" onClick={()=>void loadPricing()} className="underline">{isAr?'إعادة المحاولة':'Retry'}</button></p>}
          {!loading&&variants.length===0&&<div role="status" className="rounded-lg bg-amber-50 text-amber-900 p-3 text-sm">{isAr?'لا توجد أصناف متاحة للبيع. أضف أو فعّل المنتجات أولًا.':'No products available for sale. Add or activate products first.'} <Link href="/erp/products" className="underline">{isAr?'قائمة المنتجات':'Products'}</Link></div>}
          {sourceRequest&&<div className="border border-erp-border rounded-lg p-3 text-sm space-y-1"><strong>{isAr?'طلب الموقع: ':'Website request: '}{sourceRequest.request_number}</strong><p>{sourceRequest.product_name||'—'} · {isAr?'الكمية: ':'Quantity: '}{sourceRequest.quantity??'—'}</p><p>{sourceRequest.requester_name} · {sourceRequest.company}</p><p dir="ltr" className="text-start">{sourceRequest.requester_phone||''} {sourceRequest.requester_email||''}</p><p className="text-erp-muted text-xs">{isAr?'اختر العميل والحجم الصحيح للمنتج؛ السعر يُجلب من القائمة المعتمدة.':'Choose the customer and correct product size; price comes from the approved list.'}</p></div>}
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.filter(c => c.is_active).map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          {canCreateCustomer&&!form.customer_id&&<div className="space-y-2"><button type="button" onClick={()=>setAddingCustomer(v=>!v)} className="text-erp-primary text-sm underline">{sourceRequest?(isAr?'إضافة عميل جديد من الطلب':'Add a new customer from request'):(isAr?'إضافة عميل جديد':'Add customer')}</button>{addingCustomer&&<div className="rounded-lg border border-erp-border p-3 space-y-2"><FormField label={isAr?'اسم العميل / الشركة':'Customer / company name'} value={customerForm.name} onChange={e=>setCustomerForm(f=>({...f,name:e.target.value}))}/><FormField label={isAr?'الهاتف':'Phone'} value={customerForm.phone} onChange={e=>setCustomerForm(f=>({...f,phone:e.target.value}))}/><FormField label={isAr?'البريد الإلكتروني':'Email'} value={customerForm.email} onChange={e=>setCustomerForm(f=>({...f,email:e.target.value}))}/><FormField as="select" label={isAr?'قائمة الأسعار':'Price list'} required value={customerForm.tier} onChange={e=>setCustomerForm(f=>({...f,tier:e.target.value}))}><option value="">—</option>{tiers.filter(t=>t.is_active!==false).map(t=><option key={t.id} value={t.id}>{isAr?t.name_ar||t.name:t.name}</option>)}</FormField><button type="button" disabled={creatingCustomer||!customerForm.name.trim()||!customerForm.tier} onClick={()=>void createRequestCustomer()} className="bg-erp-primary text-white rounded px-3 py-2 text-sm disabled:opacity-50">{isAr?'حفظ العميل':'Save customer'}</button></div>}</div>}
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
