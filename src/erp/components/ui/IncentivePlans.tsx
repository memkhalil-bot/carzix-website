import { useEffect, useState } from 'react';
import { Target, RefreshCw } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import { fmtQAR, fmtDate } from '../../lib/format';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

type Basis = 'collected_revenue' | 'collected_cost';
type Plan = {id:string;employee_id:string;employee_name:string;basis:Basis;target_qar:number|null;rate_pct:number;started_at:string;closed_at:string|null;notes:string|null;collected_revenue:number;collected_base:number;pending_revenue:number;eligible_commission:number;pending_commission:number};
type Progress = {plans:Plan[];legacy_verified_commission_month:number;can_manage:boolean};
type Props = {ownOnly?:boolean;reps?:{id:string;name:string}[];employeeId?:string;revision?:number};
const input = 'w-full rounded-lg border border-erp-border bg-white text-gray-900 px-3 py-2 text-sm';
const button = 'rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 text-sm disabled:opacity-50';
const errorText = (e:unknown) => e && typeof e==='object' && 'message' in e ? String(e.message) : String(e);
const amount=(v:number|null)=>v===null?'—':fmtQAR(Number(v));
const percent=(p:Plan)=>p.target_qar && Number(p.target_qar)>0 ? Number(p.collected_base)/Number(p.target_qar)*100 : null;

export function IncentivePlans({ownOnly=false,reps=[],employeeId='',revision=0}:Props) {
 const {lang}=useLang(); const ar=lang==='ar';const tr=(a:string,e:string)=>ar?a:e;
 const [data,setData]=useState<Progress|null>(null);
 const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
 const [refresh,setRefresh]=useState(0);const [employee,setEmployee]=useState('');const [basis,setBasis]=useState<Basis>('collected_revenue');
 const [target,setTarget]=useState('');const [rate,setRate]=useState('');const [notes,setNotes]=useState('');
 const [all,setAll]=useState(false);const [closing,setClosing]=useState<Plan|null>(null);const [history,setHistory]=useState(false);
 useEffect(()=>{
  let current=true;setLoading(true);setError('');setData(null);
  supabase.rpc('erp_incentive_progress',{p_own_only:ownOnly,p_employee_id:ownOnly?null:employeeId||null}).then(({data:value,error:err})=>{
   if(!current)return; if(err)setError(err.message);else setData(value as Progress);setLoading(false);
  },e=>{if(current){setError(errorText(e));setLoading(false);}});
  return()=>{current=false;};
 },[ownOnly,employeeId,revision,refresh]);
 const valid= (all||reps.some(r=>r.id===employee)) && /^\d+(\.\d{1,2})?$/.test(rate) && Number(rate)>=0&&Number(rate)<=100&&(!target||(/^\d+(\.\d{1,2})?$/.test(target)&&Number(target)>0&&Number(target)<=99999999999));
 async function create(){
  if(!valid||busy||loading||!data?.can_manage)return;
  setBusy(true);setError('');setNotice('');
  try {const {data:n,error:err}=await supabase.rpc('open_erp_incentive_plan',{p_employee_id:all?null:employee,p_basis:basis,p_target:target?Number(target):null,p_rate:Number(rate),p_notes:notes.trim()||null});if(err)throw err;setNotice(tr('تم بدء خطة/خطط جديدة: ','Started plans: ')+String(n));setRate('');setTarget('');setNotes('');setEmployee('');setAll(false);setRefresh(x=>x+1);}
  catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 async function close(){
  if(!closing||busy||!data?.can_manage)return;setBusy(true);setError('');setNotice('');
  try{const {error:err}=await supabase.rpc('close_erp_incentive_plan',{p_plan_id:closing.id});if(err)throw err;setNotice(tr('تم إغلاق الخطة للمبيعات الجديدة. التحصيلات اللاحقة لفواتيرها تظل محتسبة.','Plan closed for new invoices. Later collections of its invoices still count.'));setClosing(null);setRefresh(x=>x+1);}
  catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 const basisLabel=(v:Basis)=>v==='collected_cost'?tr('تكلفة البضاعة المحصلة','Collected goods cost'):tr('قيمة المبيعات المحصلة','Collected sales value');
 const progress=(p:Plan)=>{const pct=percent(p);return pct===null?<span>—</span>:<div className="min-w-24"><div className="font-semibold">{pct.toFixed(1)}% {pct>=90&&<span className="text-green-700 text-xs">{tr('بلغ 90%','90% reached')}</span>}</div><div className="h-2 mt-1 rounded-full bg-gray-200 overflow-hidden"><div className="h-full bg-erp-primary" style={{width:Math.max(0,Math.min(100,pct))+'%'}}/></div><div className="text-xs text-gray-600">{tr('المتبقي','Remaining')} {amount(Math.max(0,Number(p.target_qar)-Number(p.collected_base)))}</div></div>;};
 const plans=(data?.plans??[]).filter(p=>history||!p.closed_at);
 const columns:Column<Plan>[]=[
  {key:'employee_name',header:tr('الموظف','Employee'),sortable:true},
  {key:'basis',header:tr('أساس العمولة','Basis'),render:p=>basisLabel(p.basis)},
  {key:'rate_pct',header:tr('النسبة','Rate'),render:p=>Number(p.rate_pct).toFixed(2)+'%'},
  {key:'target_qar',header:tr('الهدف','Target'),render:p=>amount(p.target_qar)},
  {key:'collected_base',header:tr('الأساس المحصل','Collected base'),render:p=>amount(p.collected_base)},
  {key:'id',header:tr('الإنجاز','Progress'),render:progress},
  {key:'eligible_commission',header:tr('مؤهلة للمراجعة','Eligible for review'),render:p=>amount(p.eligible_commission)},
  {key:'pending_commission',header:tr('غير محصلة','Uncollected estimate'),render:p=>amount(p.pending_commission)},
  {key:'started_at',header:tr('بدأت','Started'),render:p=>fmtDate(p.started_at)},
  {key:'closed_at',header:tr('الحالة','Status'),render:p=>p.closed_at?tr('مغلقة للمبيعات الجديدة','Closed for new sales'):data?.can_manage?<button className="text-erp-primary underline disabled:opacity-50" disabled={busy} onClick={()=>setClosing(p)}>{tr('إغلاق الخطة','Close plan')}</button>:tr('نشطة','Active')},
 ];
 return <section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4 space-y-4">
  <div className="flex items-center justify-between gap-2 flex-wrap"><h3 className="flex items-center gap-2 font-semibold"><Target size={18}/>{tr('أهداف وعمولات التحصيل','Collection targets & incentives')}</h3><button aria-label={tr('تحديث','Refresh')} className="border rounded-lg p-2" disabled={loading||busy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/></button></div>
  <p className="text-xs text-gray-600">{tr('المؤهلة للمراجعة = عمولة الفواتير التي تم تأكيد تحصيلها، بعد استبعاد المرتجعات. ليست مبالغ مصروفة. نسبة 90% مؤشر متابعة فقط.','Eligible for review includes verified collections, excluding returns; this is not a payout. 90% is a progress indicator only.')}</p>
  {error&&<div role="alert" className="text-sm text-red-800 bg-red-50 p-3 rounded-lg">{tr('تعذر تنفيذ العملية: ','Could not complete: ')}{error}</div>}
  {notice&&<p role="status" className="text-sm text-green-800 bg-green-50 rounded-lg p-3">{notice}</p>}
  {loading&&<p role="status" className="text-sm text-gray-600">{tr('تحميل الخطط…','Loading plans…')}</p>}
  {data&&<div className="rounded-lg bg-erp-workspace p-3 flex justify-between gap-2 flex-wrap"><span>{tr('إجمالي عمولة التحصيل المؤكد هذا الشهر (كل الخطط والعمولات السابقة)','This month’s verified commission (all plans and legacy rates)')}</span><strong>{amount(data.legacy_verified_commission_month)}</strong></div>}
  {!ownOnly&&data?.can_manage&&<form className="border border-erp-border rounded-lg p-3 space-y-3" onSubmit={e=>{e.preventDefault();void create();}}>
   <h4 className="font-semibold text-sm">{tr('بدء خطة جديدة من الآن','Start a new plan now')}</h4>
   <p className="text-xs text-gray-600">{tr('تطبق على الفواتير الميدانية الجديدة بدل نسبة الصنف إلى أن تغلق الخطة. لا تعتمد الصرف تلقائيًا ولا تميز دفعات الكونتينر المختلطة.','Applies to new field invoices instead of product rates until closed. Does not auto-approve payout or distinguish mixed container batches.')}</p>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)} disabled={busy}/>{tr('نفس النسبة لكل مندوبي المبيعات النشطين','Same rate for all active representatives')}</label>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <label className="text-sm">{tr('المندوب','Representative')}<select className={input} disabled={all||busy} value={employee} onChange={e=>setEmployee(e.target.value)}><option value="">{tr('اختر','Select')}</option>{reps.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label className="text-sm">{tr('أساس العمولة','Commission basis')}<select className={input} value={basis} disabled={busy} onChange={e=>setBasis(e.target.value as Basis)}><option value="collected_revenue">{basisLabel('collected_revenue')}</option><option value="collected_cost">{basisLabel('collected_cost')}</option></select></label>
    <label className="text-sm">{tr('الهدف بالريال (اختياري)','Target QAR (optional)')}<input className={input} type="number" min="0.01" step="0.01" value={target} onChange={e=>setTarget(e.target.value)} disabled={busy}/></label>
    <label className="text-sm">{tr('العمولة %','Commission %')}<input className={input} type="number" min="0" max="100" step="0.01" value={rate} onChange={e=>setRate(e.target.value)} disabled={busy} required/></label>
   </div>
   <label className="text-sm block">{tr('مرجع العهدة / ملاحظات','Custody reference / notes')}<input className={input} maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)} disabled={busy}/></label>
   <button type="submit" className={button} disabled={!valid||busy||loading}>{tr('اعتماد وبدء الخطة','Approve and start plan')}</button>
  </form>}
  {data&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={history} onChange={e=>setHistory(e.target.checked)}/>{tr('إظهار الخطط المغلقة أيضًا','Include closed plans')}</label>}
  {data&&(plans.length===0?<p className="text-sm text-gray-600">{tr('لا توجد خطط مطابقة.','No matching plans.')}</p>:ownOnly?<div className="space-y-3">{plans.map(p=><article key={p.id} className="border border-erp-border rounded-lg p-3 space-y-2"><div className="flex justify-between gap-2"><strong>{basisLabel(p.basis)}</strong><span>{Number(p.rate_pct).toFixed(2)}%</span></div><div className="grid grid-cols-2 gap-2 text-sm"><span>{tr('الهدف','Target')}<strong className="block">{amount(p.target_qar)}</strong></span><span>{tr('المحصل المؤهل','Collected base')}<strong className="block">{amount(p.collected_base)}</strong></span><span>{tr('عمولة مؤهلة للمراجعة','Eligible commission')}<strong className="block text-green-700">{amount(p.eligible_commission)}</strong></span><span>{tr('عمولة غير محصلة','Pending collection')}<strong className="block">{amount(p.pending_commission)}</strong></span></div>{progress(p)}<p className="text-xs text-gray-600">{fmtDate(p.started_at)} · {p.closed_at?tr('مغلقة','Closed'):tr('نشطة','Active')}{p.notes?' · '+p.notes:''}</p></article>)}</div>:<DataTable data={plans} keyField="id" columns={columns} lang={lang} exportFilename="incentive-plans"/>)}
  <ConfirmDialog open={!!closing} title={tr('إغلاق الخطة','Close plan')} message={tr('لن تطبق هذه الخطة على الفواتير الجديدة. التحصيلات اللاحقة لفواتيرها السابقة ستظل محتسبة.','New invoices will not use this plan. Later collections of its prior invoices still count.')} onClose={()=>setClosing(null)} onConfirm={()=>void close()} loading={busy}/>
 </section>;
}
