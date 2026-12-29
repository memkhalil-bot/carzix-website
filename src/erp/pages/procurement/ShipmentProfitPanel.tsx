import {useEffect,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {FormField} from '../../components/ui/FormField';
import {fmtQAR} from '../../lib/format';
export type ShipmentProfit={id:string;received_qty:number;returned_qty:number;allocated_qty:number;unallocated_qty:number;acquisition_cost_qar:number;linked_expenses_qar:number;allocation_revenue_qar:number|null;allocation_cost_qar:number|null;gross_profit_qar:number|null;contribution_qar:number|null;needs_review:boolean};
type Receipt={id:string;variant_id:string;description:string;grn_number:string;batch_number:string|null;available:number;unit_cost_qar:number};
type Sale={id:string;variant_id:string;description:string;invoice_number:string;available:number;quantity:number;line_total:number};
type Expense={id:string;expense_number:string;description:string;amount_qar:number};
type Allocation={id:string;quantity:number;revenue_qar:number;origin_cost_qar:number;evidence:string;invoice_number:string;description:string;grn_number:string};
type Options={receipts:Receipt[];sales:Sale[];expenses:Expense[];linked_expenses:(Expense&{evidence:string})[];allocations:Allocation[]};
const blank:Options={receipts:[],sales:[],expenses:[],linked_expenses:[],allocations:[]};
export function ShipmentProfitPanel({id,ar,canApprove,summary,onChanged}:{id:string;ar:boolean;canApprove:boolean;summary:ShipmentProfit|undefined;onChanged:()=>void}){
 const [data,setData]=useState<Options>(blank),[receipt,setReceipt]=useState(''),[sale,setSale]=useState(''),[qty,setQty]=useState(''),[evidence,setEvidence]=useState(''),[checked,setChecked]=useState(false),[expense,setExpense]=useState(''),[expenseEvidence,setExpenseEvidence]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[request,setRequest]=useState(()=>crypto.randomUUID());
 const load=async()=>{setLoading(true);setError('');try{const r=await supabase.rpc('erp_shipment_profit_options',{p_shipment:id});if(r.error)throw r.error;setData(r.data??blank);}catch{setError(ar?'تعذر تحميل مستندات الشحنة.':'Unable to load shipment documents.');}finally{setLoading(false);}};
 useEffect(()=>{void load();},[id,ar]);
 const r=data.receipts.find(x=>x.id===receipt),s=data.sales.find(x=>x.id===sale);
 const max=r&&s?Math.min(r.available,s.available):0;
 const money=(x:number|null|undefined)=>x==null?'—':fmtQAR(x);
 const submit=async(link:boolean)=>{if(busy)return;setBusy(true);setError('');try{
  const res=link?await supabase.rpc('erp_link_shipment_expense',{p_shipment:id,p_expense:expense,p_evidence:expenseEvidence}):await supabase.rpc('erp_allocate_shipment_sale',{p_id:request,p_shipment:id,p_grn_item:receipt,p_sale_item:sale,p_quantity:Number(qty),p_evidence:evidence,p_confirm:checked});
  if(res.error)throw res.error;setReceipt('');setSale('');setQty('');setEvidence('');setChecked(false);setExpense('');setExpenseEvidence('');setRequest(crypto.randomUUID());await load();onChanged();
 }catch(e){const m=String((e as {message?:string}).message??'');setError(m.includes('EXCEEDS')?(ar?'الكمية أكبر من الرصيد المتاح للتخصيص.':'Quantity exceeds available allocation.'):m.includes('UNVERIFIED')?(ar?'المستند غير مؤهل أو توجد مرتجعات أو إشعارات دائن تحتاج مراجعة.':'Unverified document or returns/credits requiring review.'):(ar?'تعذر حفظ الربط. تحقق من المستندات والصلاحيات.':'Unable to save allocation. Check documents and permissions.'));}finally{setBusy(false);}};
 const button='bg-erp-primary rounded-lg px-3 py-2 text-white text-sm disabled:opacity-50';
 return <div className="space-y-5">
  {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
  <div className="grid grid-cols-2 gap-3 text-sm">{([[ar?'تكلفة الاستلام الصافية':'Net acquisition cost',money(summary?.acquisition_cost_qar)],[ar?'مصروفات مرتبطة مرحلة':'Linked posted expenses',money(summary?.linked_expenses_qar)],[ar?'إيراد الكميات المؤكدة':'Verified allocated revenue',money(summary?.allocation_revenue_qar)],[ar?'تكلفة أصل الكميات المباعة':'Origin cost of allocated sales',money(summary?.allocation_cost_qar)],[ar?'مجمل ربح الكميات المؤكدة':'Verified allocated gross profit',money(summary?.gross_profit_qar)],[ar?'المساهمة بعد المصروفات المرتبطة':'Contribution after linked expenses',money(summary?.contribution_qar)],[ar?'كمية غير مخصصة للمبيعات':'Quantity not allocated to sales',summary?.unallocated_qty??'—']] as [string,string|number][]).map(([label,value])=><div key={label} className="border border-erp-border rounded-lg p-3"><div className="text-erp-muted">{label}</div><strong className="break-words">{value}</strong></div>)}</div>
  <p className="text-sm text-erp-muted">{ar?'تقرير إداري مبني على الكميات الموثقة فقط، وليس ربحًا نهائيًا للكونتينر أو بديلًا لتكلفة المتوسط المحاسبية. الكميات غير المخصصة قد تكون متبقية أو مباعة بلا تتبع. المصروفات المضافة تخص الشحنة بالكامل.':'Management report on verified quantities only, not final container profit or a replacement for weighted-average ledger cost. Unallocated units may be remaining stock or untraced sales. Linked expenses cover the whole shipment.'}</p>
  {summary?.needs_review&&<p className="text-amber-900 bg-amber-50 p-3 rounded text-sm">{ar?'توجد مرتجعات مبيعات أو إشعارات دائن بعد التخصيص. الربح محجوب حتى التسوية.':'Sales returns or credits affect allocated invoices. Profit is withheld pending reconciliation.'}</p>}
  {canApprove&&<div className="space-y-3 border-t border-erp-border pt-4"><h3 className="font-semibold">{ar?'تخصيص بيع مؤكد من دفعة الاستلام':'Allocate confirmed sale to receipt batch'}</h3>
   <FormField as="select" label={ar?'دفعة الاستلام':'Receipt batch'} value={receipt} onChange={e=>{setReceipt(e.target.value);setSale('');setQty('');}}><option value="">—</option>{data.receipts.filter(x=>x.available>0).map(x=><option key={x.id} value={x.id}>{x.grn_number} · {x.description} · {x.batch_number??'—'} ({x.available})</option>)}</FormField>
   <FormField as="select" label={ar?'بند فاتورة المبيعات':'Sales invoice line'} value={sale} onChange={e=>{setSale(e.target.value);setQty('');}}><option value="">—</option>{data.sales.filter(x=>x.variant_id===r?.variant_id&&x.available>0).map(x=><option key={x.id} value={x.id}>{x.invoice_number} · {x.description} ({x.available})</option>)}</FormField>
   <FormField type="number" min="0.001" step="0.001" max={max} label={ar?'الكمية المباعة من الدفعة':'Quantity sold from batch'} hint={(ar?'الحد المتاح: ':'Maximum: ')+max} value={qty} onChange={e=>setQty(e.target.value)}/>
   <FormField as="textarea" label={ar?'مرجع إثبات الدفعة أو مستند الصرف':'Batch or dispatch evidence reference'} value={evidence} onChange={e=>setEvidence(e.target.value)}/>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>{ar?'أؤكد مطابقة الدفعة الفعلية مع مستند البيع، وليس مجرد تطابق المنتج.':'I verified physical lot provenance, not merely matching SKU.'}</label>
   <button className={button} disabled={busy||loading||!r||!s||!checked||!evidence.trim()||!(Number(qty)>0&&Number(qty)<=max)} onClick={()=>submit(false)}>{ar?'اعتماد الربط':'Verify allocation'}</button>
   <h3 className="font-semibold pt-3">{ar?'ربط مصروف فعلي مرحّل':'Link actual posted expense'}</h3>
   <FormField as="select" label={ar?'المصروف':'Expense'} value={expense} onChange={e=>setExpense(e.target.value)}><option value="">—</option>{data.expenses.map(x=><option key={x.id} value={x.id}>{x.expense_number} — {x.description} — {money(x.amount_qar)}</option>)}</FormField>
   <FormField label={ar?'مرجع يثبت أن المصروف يخص الشحنة':'Evidence that expense belongs to shipment'} value={expenseEvidence} onChange={e=>setExpenseEvidence(e.target.value)}/>
   <button className={button} disabled={busy||loading||!expense||!expenseEvidence.trim()} onClick={()=>submit(true)}>{ar?'ربط المصروف':'Link expense'}</button>
  </div>}
  <h3 className="font-semibold">{ar?'المصروفات المرتبطة':'Linked expenses'}</h3>
  {data.linked_expenses.map(x=><div key={x.id} className="border border-erp-border rounded p-3 text-sm">{x.expense_number} · {x.description} · {money(x.amount_qar)}<p className="text-erp-muted break-words">{x.evidence}</p></div>)}
  <h3 className="font-semibold">{ar?'سجل التخصيصات الموثقة':'Verified allocations'}</h3>
  {data.allocations.map(x=><div key={x.id} className="border border-erp-border rounded p-3 text-sm"><strong>{x.invoice_number} · {x.grn_number}</strong><p>{x.description} · {x.quantity} · {money(x.revenue_qar)} / {money(x.origin_cost_qar)}</p><p className="text-erp-muted break-words">{x.evidence}</p></div>)}
  {!loading&&!data.allocations.length&&<p className="text-sm text-erp-muted">{ar?'لا توجد تخصيصات مؤكدة.':'No verified allocations.'}</p>}
 </div>;
}
