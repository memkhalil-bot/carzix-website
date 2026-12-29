import { useEffect,useState } from 'react';
import { DataTable,type Column } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import { FormField } from '../ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fmtQAR,todayISO,uuid } from '../../lib/format';
import { advanceError,applyAdvance,fetchAdvanceApplications,fetchSupplierAdvances,recordAdvance,resolveAdvancePO,type SupplierAdvance,type SupplierAdvanceApplication } from '../../api/supplierAdvances';

type Props={poId?:string|null; grnId?:string|null; orderStatus?:string; invoiceId?:string; eligible?:boolean; outstanding?:number; onApplied?:()=>void};
export function SupplierAdvancePanel({poId,grnId,orderStatus,invoiceId,eligible,outstanding=0,onApplied}:Props) {
  const {lang,isAr:ar}=useLang();
  const {hasPermission}=useAuth();
  const view=hasPermission('finance','view');
  const canPost=view&&hasPermission('finance','create')&&hasPermission('finance','approve');
  const [resolved,setResolved]=useState<string|null>(null);
  const [rows,setRows]=useState<SupplierAdvance[]>([]);
  const [applications,setApplications]=useState<SupplierAdvanceApplication[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<SupplierAdvance|null>(null);
  const [requestId,setRequestId]=useState('');
  const [amount,setAmount]=useState('');
  const [currency,setCurrency]=useState<'QAR'|'USD'>('QAR');
  const [method,setMethod]=useState<''|'cash'|'bank_transfer'>('');
  const [date,setDate]=useState(todayISO());
  const [reference,setReference]=useState('');
  const load=async()=>{
    if(!view)return;
    setLoading(true);setError('');
    try {
      const key=await resolveAdvancePO(poId,grnId);setResolved(key);
      const [data,applied]=await Promise.all([key?fetchSupplierAdvances(key):Promise.resolve([]),invoiceId?fetchAdvanceApplications(invoiceId):Promise.resolve([])]);
      setRows(data);setApplications(applied);
    }catch(e){setError(advanceError(e,ar));}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[poId,grnId,invoiceId,view,ar]);
  if(!view)return null;
  const start=(row:SupplierAdvance|null)=>{
    setSelected(row);setRequestId(uuid());setAmount(row?String(Math.min(Number(row.remaining_qar),outstanding)):'');
    setDate(todayISO());setCurrency('QAR');setMethod('');setReference('');setError('');setOpen(true);
  };
  const submit=async()=>{
    const value=Number(amount);
    if(!resolved||!Number.isFinite(value)||value<=0||!date||(!selected&&(!method||!reference.trim()))){setError(advanceError(new Error('ADVANCE_INVALID'),ar));return;}
    setBusy(true);setError('');
    try{
      if(selected&&invoiceId)await applyAdvance({id:requestId,advanceId:selected.id,invoiceId,amount:value,date});
      else if(method)await recordAdvance({id:requestId,poId:resolved,amount:value,currency,method,date,reference});
      else throw new Error('ADVANCE_INVALID');
      setOpen(false);await load();onApplied?.();
    }catch(e){setError(advanceError(e,ar));}
    finally{setBusy(false);}
  };
  const cols:Column<SupplierAdvance>[]=[
    {key:'advance_number',header:ar?'رقم الدفعة':'Advance #'},
    {key:'payment_date',header:ar?'التاريخ':'Date'},
    {key:'amount',header:ar?'المبلغ الأصلي':'Original amount',render:r=>`${r.currency} ${Number(r.amount).toFixed(2)}`},
    {key:'amount_qar',header:ar?'قيمة الدفعة':'Advance QAR',render:r=>fmtQAR(r.amount_qar)},
    {key:'applied_qar',header:ar?'المسوّى':'Applied',render:r=>fmtQAR(r.applied_qar)},
    {key:'remaining_qar',header:ar?'الرصيد المتاح':'Available',render:r=>fmtQAR(r.remaining_qar)},
    {key:'bank_reference',header:ar?'مرجع الدفع':'Payment reference'},
    {key:'id',header:ar?'الإجراءات':'Actions',render:r=>invoiceId&&eligible&&canPost&&Number(r.remaining_qar)>0?<button className="text-erp-primary hover:underline text-sm" onClick={()=>start(r)}>{ar?'تسوية':'Apply'}</button>:null},
  ];
  return <section className="bg-white rounded-xl border border-erp-border p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold text-erp-text">{ar?'دفعات المورد المقدمة':'Supplier advances'}</h2><p className="text-sm text-erp-muted">{ar?'تسوية الدفعة تقلل المبلغ المستحق دون دفع جديد.':'Applying an advance reduces the balance without another payment.'}</p></div>
      {!invoiceId&&canPost&&resolved&&orderStatus&&!['cancelled','rejected'].includes(orderStatus)&&<button onClick={()=>start(null)} className="rounded-lg bg-erp-primary px-3 py-2 text-white text-sm">{ar?'تسجيل دفعة مقدمة':'Record advance'}</button>}
    </div>
    {error&&<p role="alert" className="text-red-700 text-sm bg-red-50 rounded p-2">{error}</p>}
    {!loading&&!resolved&&<p className="text-sm text-erp-muted">{ar?'لا يوجد أمر شراء مرتبط.':'No linked purchase order.'}</p>}
    {resolved&&<><div className="text-sm font-semibold">{ar?'إجمالي الرصيد غير المسوّى':'Total unapplied balance'}: {fmtQAR(rows.reduce((sum,r)=>sum+Number(r.remaining_qar),0))}</div>
      <DataTable data={rows} columns={cols} loading={loading} keyField="id" lang={lang} emptyMessage={ar?'لا توجد دفعات مقدمة':'No advances'} /></>}
    {invoiceId&&applications.length>0&&<><h3 className="font-medium">{ar?'التسويات على هذه الفاتورة':'Applications to this invoice'}</h3><DataTable data={applications} columns={[
      {key:'application_date',header:ar?'التاريخ':'Date'},{key:'advance_id',header:ar?'الدفعة':'Advance',render:r=>rows.find(x=>x.id===r.advance_id)?.advance_number??'—'},
      {key:'amount_qar',header:ar?'المسوّى':'Applied',render:r=>fmtQAR(r.amount_qar)}
    ]} keyField="id" lang={lang}/></>}
    <Drawer open={open} onClose={()=>{if(!busy)setOpen(false);}} title={selected?(ar?'تسوية الدفعة':'Apply advance'):(ar?'تسجيل دفعة مقدمة للمورد':'Record supplier advance')}
      footer={<><button disabled={busy} onClick={()=>setOpen(false)} className="border rounded-lg px-3 py-2">{ar?'إلغاء':'Cancel'}</button><button disabled={busy} onClick={submit} className="bg-erp-primary text-white rounded-lg px-3 py-2 disabled:opacity-50">{busy?(ar?'جارٍ الحفظ':'Saving'):(ar?'تأكيد الترحيل':'Confirm posting')}</button></>}>
      <div className="space-y-3">
        {error&&<p role="alert" className="text-red-700 bg-red-50 rounded p-2 text-sm">{error}</p>}
        <p className="text-sm text-erp-muted">{selected?(ar?'سيتم تخفيض رصيد المورد من الدفعة المسجلة، دون خصم جديد من البنك.':'Supplier liability is reduced using a previously recorded advance; no new bank debit.'):(ar?'سجّل المبلغ المدفوع بالفعل فقط. الدفعة تُرحّل إلى حساب دفعات مقدمة وليس المصروفات.':'Record only money actually paid. Posting is to supplier advances, not expenses.')}</p>
        {!selected&&<FormField as="select" label={ar?'عملة الدفع':'Currency'} value={currency} onChange={e=>setCurrency(e.target.value as 'QAR'|'USD')} disabled={busy}><option value="QAR">QAR</option><option value="USD">USD</option></FormField>}
        <FormField required type="number" min="0.001" step="0.001" label={`${ar?'المبلغ':'Amount'} (${selected?'QAR':currency})`} value={amount} onChange={e=>setAmount(e.target.value)} disabled={busy}/>
        <FormField required type="date" max={todayISO()} label={ar?'التاريخ الفعلي':'Actual date'} value={date} onChange={e=>setDate(e.target.value)} disabled={busy}/>
        {!selected&&<><FormField as="select" required label={ar?'طريقة الدفع':'Payment method'} value={method} onChange={e=>setMethod(e.target.value as ''|'cash'|'bank_transfer')} disabled={busy}><option value="">—</option><option value="cash">{ar?'نقدي':'Cash'}</option><option value="bank_transfer">{ar?'تحويل بنكي':'Bank transfer'}</option></FormField>
        <FormField required label={ar?'مرجع التحويل أو سند الصرف':'Transfer or voucher reference'} value={reference} onChange={e=>setReference(e.target.value)} disabled={busy}/></>}
      </div>
    </Drawer>
  </section>;
}
