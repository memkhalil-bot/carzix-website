import { useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { fmtQAR, fmtDate } from '../../lib/format';
type Snapshot = { gross:number; returns:number; collections:number; refunds:number; cash:number; cash_refunds:number; pending:number };
type Row = { id:string; employee_id:string; rep_name:string; closing_date:string; total_sales:number; total_collections:number; status:string; notes:string|null; field_reconciled:boolean; cash_collected:number|null; cash_refunded:number|null; declared_cash:number|null };
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qatar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const btn = 'rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 text-sm font-medium disabled:opacity-50';
const input = 'border border-erp-border bg-white text-gray-900 rounded-lg p-2 text-sm w-full';
export function DailyClosing() {
 const {lang}=useLang(); const {employee}=useAuth(); const ar=lang==='ar'; const tr=(a:string,e:string)=>ar?a:e;
 const manager=employee?.roles.some(r=>r==='owner'||r==='admin')??false;
 const rep=employee?.roles.includes('sales_rep')??false;
 const [rows,setRows]=useState<Row[]>([]),[snap,setSnap]=useState<Snapshot|null>(null),[day,setDay]=useState(today),[cash,setCash]=useState(''),[note,setNote]=useState(''),[search,setSearch]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 const [review,setReview]=useState<Row|null>(null),[checked,setChecked]=useState(false);
 useEffect(()=>{
  let active=true; if(!employee?.id){setLoading(false);return;}
  setLoading(true);setError('');setRows([]);setSnap(null);
  const run=async()=>{
   let q=supabase.from('daily_closings').select('id,employee_id,closing_date,total_sales,total_collections,status,notes,field_reconciled,cash_collected,cash_refunded,declared_cash,employees!daily_closings_employee_id_fkey(full_name,full_name_ar)').order('closing_date',{ascending:false}).limit(100);
   if(!manager)q=q.eq('employee_id',employee.id);
   const {data,error:err}=await q;
   if(!active)return;
   if(err){console.error('Daily closing list query failed',err);setError(tr('تعذر تحميل سجل الإغلاقات. يرجى التحديث أو التواصل مع مسؤول النظام.','Unable to load closing records. Refresh or contact your administrator.'));}
   else setRows((data??[]).map((r:any)=>({...r,rep_name:ar?(r.employees?.full_name_ar||r.employees?.full_name||'—'):(r.employees?.full_name||'—')})));
   if(rep){const {data:summary,error:summaryError}=await supabase.rpc('erp_field_close_preview',{p_day:day});if(active&&!summaryError)setSnap(summary);}
   if(active)setLoading(false);
  };void run().catch(e=>{if(active){setError(e.message??String(e));setLoading(false);}});return()=>{active=false;};
 },[employee?.id,manager,rep,day,ar,revision]);
 const submit=async()=>{
  if(!snap||!rep||busy||!cash.trim())return;
  const n=Number(cash);
  if(!Number.isFinite(n)||!/^-?\d+(\.\d{1,2})?$/.test(cash)){setError(tr('أدخل صافي النقد بدقة منزلتين.','Enter net counted cash to two decimals.'));return;}
  setBusy(true);setError('');setNotice('');
  try{const {error:err}=await supabase.rpc('submit_field_day_close',{p_day:day,p_declared_cash:n,p_notes:note.trim()||null});if(err)throw err;
   setNotice(tr('تم إرسال الإغلاق للمراجعة.','Closing submitted for review.'));setRevision(x=>x+1);
  }catch(e:any){setError(e.message??String(e));}finally{setBusy(false);}
 };
 const approve=async()=>{
  if(!review||!checked||busy||!manager)return;
  setBusy(true);setError('');setNotice('');
  try{const {error:err}=await supabase.rpc('approve_field_day_close',{p_close_id:review.id});if(err)throw err;setNotice(tr('تم اعتماد الإغلاق.','Closing approved.'));setReview(null);setChecked(false);setRevision(x=>x+1);}
  catch(e:any){setError(e.message??String(e));}finally{setBusy(false);}
 };
 const visible=rows.filter(r=>r.rep_name.toLowerCase().includes(search.toLowerCase())||r.closing_date.includes(search));
 const diff=(r:Row)=>r.declared_cash===null||r.cash_collected===null||r.cash_refunded===null?null:Number(r.declared_cash)-Number(r.cash_collected)+Number(r.cash_refunded);
 return <Shell title={tr('الإغلاق اليومي','Daily closing')}><div className="space-y-4">
  {error&&<p role="alert" className="p-3 rounded-lg bg-red-50 text-red-800">{error}</p>}
  {notice&&<p role="status" className="p-3 rounded-lg bg-green-50 text-green-800">{notice}</p>}
  <button className={btn} disabled={busy||loading} onClick={()=>setRevision(x=>x+1)}>{tr('تحديث','Refresh')}</button>
  {rep&&<section className="rounded-xl bg-white border border-erp-border text-gray-900 p-4 space-y-3">
   <h2 className="font-semibold">{tr('تسوية يوم العمل','Workday reconciliation')}</h2>
   <label className="block text-sm max-w-xs">{tr('تاريخ العمل','Work date')}<input className={input} type="date" value={day} max={today()} onChange={e=>{setDay(e.target.value);setCash('');setNote('');}}/></label>
   {snap?<><div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[[tr('إجمالي البيع','Gross sales'),snap.gross],[tr('المرتجعات','Returns'),snap.returns],[tr('التحصيل','Collections'),snap.collections],[tr('رد المبالغ','Refunds'),snap.refunds],[tr('صافي النقد المتوقع','Expected net cash'),Number(snap.cash)-Number(snap.cash_refunds)]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-gray-50 p-3"><div className="text-sm text-gray-600">{label}</div><strong>{fmtQAR(Number(value))}</strong></div>)}</div>
   <p className="text-sm text-gray-700">{tr('يجب نهاية الدوام ومراجعة كل التحصيلات قبل الإغلاق. الإغلاق يمنع أي عملية مالية جديدة لنفس اليوم.','End work and verify all collections before closing. Closing prevents new financial activity on that day.')}</p>
   {Number(snap.pending)>0&&<p className="text-amber-800 text-sm">{snap.pending} {tr('فاتورة بانتظار التحصيل أو المرتجع','invoices pending verification or return')}</p>}
   <div className="grid md:grid-cols-2 gap-3"><label className="text-sm">{tr('صافي النقدية الفعلية (مقبوضات ناقص المبالغ المردودة)','Actual net cash (receipts less refunds)')}<input className={input} type="number" step="0.01" value={cash} onChange={e=>setCash(e.target.value)}/></label><label className="text-sm">{tr('ملاحظات التسوية','Reconciliation notes')}<input className={input} value={note} onChange={e=>setNote(e.target.value)}/></label></div>
   <button className={btn} disabled={busy||loading||!cash.trim()||Number(snap.pending)>0} onClick={submit}>{tr('إرسال الإغلاق','Submit closing')}</button></>:<p className="text-sm text-amber-800">{tr('مسار التسوية غير متاح حتى تثبيت قاعدة البيانات.','Reconciliation unavailable until the database integration is installed.')}</p>}
  </section>}
  <section className="rounded-xl bg-white border border-erp-border text-gray-900 p-4 space-y-3"><h2 className="font-semibold">{tr('سجل الإغلاقات','Closing records')}</h2>
   <input className={input+' max-w-sm'} type="search" placeholder={tr('بحث بالمندوب أو التاريخ','Search rep or date')} value={search} onChange={e=>setSearch(e.target.value)}/>
   {loading?<p>{tr('جاري التحميل…','Loading…')}</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-gray-50"><tr>{[tr('المندوب','Rep'),tr('التاريخ','Date'),tr('صافي المبيعات','Net sales'),tr('صافي التحصيل','Net collections'),tr('فرق النقد','Cash difference'),tr('الحالة','Status')].map(x=><th key={x} className="text-start p-3 whitespace-nowrap">{x}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id} className="border-b border-gray-200"><td className="p-3">{r.rep_name}</td><td className="p-3">{fmtDate(r.closing_date)}</td><td className="p-3">{fmtQAR(Number(r.total_sales))}</td><td className="p-3">{fmtQAR(Number(r.total_collections))}</td><td className="p-3">{diff(r)===null?'—':fmtQAR(diff(r)!)}</td><td className="p-3">{r.status==='approved'?tr('معتمد','Approved'):r.status==='submitted'?tr('قيد المراجعة','Submitted'):tr('مسودة','Draft')}{manager&&r.field_reconciled&&r.status==='submitted'&&<button className="text-erp-primary underline block mt-1" onClick={()=>{setReview(r);setChecked(false);}}>{tr('مراجعة','Review')}</button>}</td></tr>)}</tbody></table>{visible.length===0&&<p className="p-3 text-gray-600">{tr('لا توجد سجلات','No records')}</p>}</div>}
   {review&&<div className="rounded-lg p-4 bg-amber-50 space-y-3"><strong>{review.rep_name} — {fmtDate(review.closing_date)}</strong><p>{tr('فرق النقدية','Cash difference')}: {diff(review)===null?'—':fmtQAR(diff(review)!)}</p><label className="flex items-center gap-2"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>{tr('تمت مراجعة المستندات وصافي النقدية','Supporting receipts and net cash reviewed')}</label><div className="flex gap-2"><button className={btn} disabled={busy||!checked||diff(review)!==0} onClick={approve}>{tr('اعتماد الإغلاق','Approve close')}</button><button className="border rounded-lg px-3 py-2" onClick={()=>setReview(null)}>{tr('إلغاء','Cancel')}</button></div></div>}
  </section>
 </div></Shell>;
}
