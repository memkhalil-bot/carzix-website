import { useEffect, useState } from 'react';
import { CheckCircle, XCircle, FileText, Phone, MessageCircle, Plus } from 'lucide-react';
import { Link } from 'wouter';
import { useAuth } from '../../contexts/AuthContext';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchProductRequests, updateRequestStatus } from '../../api/website';
import type { ProductRequest } from '../../api/types';
import { fmtDate } from '../../lib/format';

export function ProductRequests() {
  const { lang } = useLang();
  const ar=lang==='ar';
  const {hasPermission}=useAuth();
  const canEdit=hasPermission('website','edit');
  const canQuote=hasPermission('sales','create')&&hasPermission('sales','edit');
  const [busy,setBusy]=useState<string|null>(null);
  const [rows, setRows] = useState<ProductRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    setMsg('');
    fetchProductRequests()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.product_name?.toLowerCase().includes(q) || r.requester_name?.toLowerCase().includes(q) || r.requester_email?.toLowerCase().includes(q) || r.requester_phone?.includes(q) || r.requester_whatsapp?.includes(q) || r.company?.toLowerCase().includes(q) || r.request_number?.toLowerCase().includes(q);
  });

  const handleStatus = async (id: string, status: string) => {
    if(!canEdit||busy)return;
    setBusy(id);
    try { await updateRequestStatus(id, status); load(); }
    catch (e) { setMsg(e instanceof Error?e.message:ar?'تعذر تعديل الحالة':'Could not update status'); }
    finally {setBusy(null);}
  };

  const columns: Column<ProductRequest>[] = [
    { key: 'product_name', header: ar?'المنتج المطلوب':'Product requested', pinned:true, render: r => r.product_name || '—' },
    { key: 'quantity', header: ar?'الكمية':'Quantity', render: r => r.quantity ?? '—' },
    { key: 'created_at', header: ar?'التاريخ':'Date', render: r => fmtDate(r.created_at) },
    { key: 'requester_name', header: ar?'الاسم':'Name', render: r => <div>{r.requester_name||'—'}{r.company&&<div className="text-xs text-erp-muted">{r.company}</div>}</div> },
    { key: 'requester_phone', header: ar?'رقم الهاتف':'Phone', render: r => r.requester_phone ? <a dir="ltr" href={'tel:'+r.requester_phone.replace(/[^+0-9]/g,'')} className="inline-flex gap-1 items-center text-erp-primary whitespace-nowrap"><Phone size={13}/>{r.requester_phone}</a> : '—' },
    { key: 'requester_whatsapp', header: 'WhatsApp', render: r => { const raw=r.requester_whatsapp; const digits=raw?.replace(/\D/g,'')??''; const phone=digits.length===8?'974'+digits:digits.startsWith('00')?digits.slice(2):digits; return raw ? <a dir="ltr" target="_blank" rel="noopener noreferrer" href={'https://wa.me/'+phone} className="inline-flex gap-1 items-center text-green-700 whitespace-nowrap"><MessageCircle size={14}/>{raw}</a> : <span className="text-erp-muted text-xs">{ar?'غير محدد':'Not provided'}</span>; } },
    { key: 'requester_email', header: ar?'البريد الإلكتروني':'Email', render: r => r.requester_email?<a href={'mailto:'+r.requester_email} className="text-erp-primary hover:underline text-xs">{r.requester_email}</a>:'—' },
    { key: 'notes', header: ar?'الملاحظات':'Notes', render: r => r.notes ? <span className="text-xs whitespace-pre-wrap">{r.notes}</span> : '—' },
    { key: 'status', header: t('common.status',lang), render: r => <StatusPill status={r.status} label={ar?({new:'جديد',contacted:'تم التواصل',quoted:'تم إعداد عرض سعر',closed:'مغلق'} as Record<string,string>)[r.status]||r.status:r.status} /> },
    { key: 'actions', header: t('common.actions',lang), render: r => (
      <div className="flex flex-wrap gap-2 min-w-max">
        {r.converted_to_quotation_id&&canQuote?<Link href={'/erp/sales/quotations?quotation='+r.converted_to_quotation_id} className="inline-flex gap-1 items-center text-erp-primary text-xs"><FileText size={14}/>{ar?'عرض السعر':'View quotation'}</Link>:null}
        {!r.converted_to_quotation_id&&canQuote&&canEdit&&['new','contacted'].includes(r.status)&&<Link href={'/erp/sales/quotations?request='+r.id} className="inline-flex gap-1 items-center rounded bg-erp-primary text-white px-2 py-1.5 text-xs"><FileText size={14}/>{ar?'إنشاء عرض سعر':'Create quotation'}</Link>}
        {canEdit&&r.status==='new'&&<button disabled={!!busy} onClick={()=>void handleStatus(r.id,'contacted')} className="inline-flex gap-1 items-center text-xs text-green-700"><CheckCircle size={14}/>{ar?'تم التواصل':'Contacted'}</button>}
        {canEdit&&['new','contacted','quoted'].includes(r.status)&&<button disabled={!!busy} onClick={()=>void handleStatus(r.id,'closed')} className="inline-flex gap-1 items-center text-xs text-red-600"><XCircle size={14}/>{ar?'إغلاق':'Close'}</button>}
      </div>
    ) },
  ];

  return (
    <Shell title={lang === 'ar' ? 'طلبات المنتجات' : 'Product Requests'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap items-center justify-between gap-2"><SearchBar value={search} onChange={setSearch}/>{canQuote&&<Link href="/erp/sales/quotations?new=1" className="inline-flex gap-1 items-center px-3 py-2 rounded-lg bg-erp-primary text-white text-sm"><Plus size={15}/>{ar?'عرض سعر جديد':'New quotation'}</Link>}</div>
        <DataTable data={filtered} columns={columns} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="website-requests" lang={lang} />
      </div>
    </Shell>
  );
}
