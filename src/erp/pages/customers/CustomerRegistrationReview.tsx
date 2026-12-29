import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { supabase } from '../../lib/supabase';
import type { Customer } from '../../api/types';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { DataTable, type Column } from '../../components/ui/DataTable';

type Request = {visit_id:string;visit_number:string;visit_date:string;employee_name:string|null;details:{name:string;name_ar?:string;phone:string;contact_name?:string;whatsapp?:string;city?:string;address?:string};status:'pending'|'approved'|'rejected';review_note:string|null;customer_id:string|null;lat:number|null;lng:number|null};
export function CustomerRegistrationReview({ar,lang,customers,onReviewed}:{ar:boolean;lang:'ar'|'en';customers:Customer[];onReviewed:()=>void}){
 const [rows,setRows]=useState<Request[]>([]),[loading,setLoading]=useState(true),[selected,setSelected]=useState<Request|null>(null),[note,setNote]=useState(''),[existing,setExisting]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=async()=>{setLoading(true);setError('');try{const {data,error:e}=await supabase.rpc('erp_customer_registration_queue');if(e)throw e;setRows(data??[]);}catch{setError(ar?'تعذر تحميل طلبات اعتماد العملاء.':'Unable to load customer registration requests.');}finally{setLoading(false);}};
 useEffect(()=>{void load();},[ar]);
 const decide=async(approve:boolean)=>{if(!selected||busy||!note.trim())return;setBusy(true);setError('');try{
  const {error:e}=await supabase.rpc('erp_review_customer_registration',{p_visit_id:selected.visit_id,p_approve:approve,p_note:note,p_existing_customer:approve?existing||null:null});
  if(e)throw e;setSelected(null);await load();onReviewed();
 }catch(e){const msg=(e as {message?:string}).message??'';setError(msg.includes('CUSTOMER_REVIEW_DUPLICATE')?(ar?'رقم الهاتف موجود لعميل آخر. راجع البيانات واختر ربط العميل الموجود.':'Phone already belongs to a customer. Review and link the existing customer.'):(ar?'تعذر حفظ قرار المراجعة. حدّث القائمة وحاول مجددًا.':'Unable to save review. Refresh and try again.'));}finally{setBusy(false);}};
 const columns:Column<Request>[]=[
  {key:'visit_date',header:ar?'التاريخ':'Date'},
  {key:'details',header:ar?'اسم العميل المحتمل':'Prospect',render:r=>r.details.name_ar||r.details.name},
  {key:'employee_name',header:ar?'المندوب':'Representative'},
  {key:'status',header:ar?'الحالة':'Status',render:r=>ar?({pending:'بانتظار الاعتماد',approved:'معتمد',rejected:'مرفوض'}[r.status]):r.status},
  {key:'visit_id',header:ar?'الإجراءات':'Actions',render:r=><button className="text-erp-primary underline" onClick={()=>{setSelected(r);setNote('');setExisting('');setError('');}}>{ar?'عرض الطلب':'Review'}</button>}
 ];
 return <section className="rounded-xl border border-erp-border bg-white p-4 space-y-3">
 <h2 className="font-semibold">{ar?'طلبات اعتماد العملاء الجدد':'New customer registration'} ({rows.filter(r=>r.status==='pending').length})</h2>
 {error&&!selected&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 <DataTable columns={columns} data={rows} loading={loading} keyField="visit_id" lang={lang}/>
 <Drawer open={!!selected} title={ar?'مراجعة طلب العميل':'Review customer request'} onClose={()=>{if(!busy){setSelected(null);setError('');}}} footer={selected?.status==='pending'?<div className="flex gap-2"><button disabled={busy||!note.trim()} className="bg-erp-primary text-white rounded-lg px-4 py-2 disabled:opacity-50" onClick={()=>decide(true)}>{ar?'اعتماد':'Approve'}</button><button disabled={busy||!note.trim()} className="border border-red-300 text-red-700 rounded-lg px-4 py-2 disabled:opacity-50" onClick={()=>decide(false)}>{ar?'رفض':'Reject'}</button></div>:undefined}>
 {selected&&<div className="space-y-4">
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 <dl className="grid grid-cols-2 gap-3 break-words text-sm">{([[ar?'الاسم':'Name',selected.details.name],[ar?'الاسم العربي':'Arabic name',selected.details.name_ar],[ar?'المسؤول':'Contact',selected.details.contact_name],[ar?'الهاتف':'Phone',selected.details.phone],[ar?'واتساب':'WhatsApp',selected.details.whatsapp],[ar?'المدينة':'City',selected.details.city],[ar?'العنوان':'Address',selected.details.address],[ar?'المندوب':'Representative',selected.employee_name],[ar?'رقم الزيارة':'Visit number',selected.visit_number],[ar?'الموقع':'Coordinates',selected.lat==null?'—':selected.lat+', '+selected.lng]] as [string,string|null|undefined][]).map(([k,v])=><div key={k}><dt className="text-erp-muted">{k}</dt><dd>{v||'—'}</dd></div>)}</dl>
 <Link href="/erp/field-sales/visits" className="text-erp-primary underline">{ar?'فتح زيارات العملاء والصور':'Open visit log and photos'}</Link>
 {selected.status==='pending'?<>
 <FormField as="select" label={ar?'ربط بعميل موجود (اختياري)':'Link existing customer (optional)'} value={existing} onChange={e=>setExisting(e.target.value)}><option value="">{ar?'إنشاء عميل جديد':'Create new customer'}</option>{customers.filter(c=>c.is_active).map(c=><option key={c.id} value={c.id}>{c.name} — {c.phone}</option>)}</FormField>
 <FormField as="textarea" label={ar?'ملاحظات قرار الاعتماد أو الرفض':'Review decision notes'} required value={note} onChange={e=>setNote(e.target.value)}/>
 </>:<><p>{selected.review_note}</p>{selected.customer_id&&<Link href={'/erp/customers/'+selected.customer_id} className="text-erp-primary underline">{ar?'ملف العميل':'Customer profile'}</Link>}</>}
 </div>}
 </Drawer></section>;
}
