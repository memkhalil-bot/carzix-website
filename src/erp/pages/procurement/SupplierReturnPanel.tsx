import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { FormField } from '../../components/ui/FormField';
import { Drawer } from '../../components/ui/Drawer';
import { fmtQAR } from '../../lib/format';
type Item={id:string;variant_id:string;description:string;quantity_received:number;unit_cost_usd:number;product_variants?:{sku:string}};
type Refund={id:string;amount_qar:number;bank_reference:string;payment_date:string;method:string};
type Return={id:string;grn_item_id:string;quantity:number;credit_reference:string;return_date:string;credit_qar:number;ap_credit_qar:number;refund_due_qar:number;erp_supplier_refunds:Refund[]};
type Invoice={id:string;grn_id:string|null;currency:string;exchange_rate:number;amount_due:number;total_amount:number;amount_paid:number;journal_entry_id:string|null};
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Qatar'});
export function SupplierReturnPanel({invoice,onPosted}:{invoice:Invoice;onPosted:()=>void}){
 const {isAr:ar}=useLang();const {hasPermission}=useAuth();
 const allowed=hasPermission('finance','approve')&&hasPermission('procurement','approve')&&hasPermission('inventory','edit');
 const [rows,setRows]=useState<Return[]>([]),[items,setItems]=useState<Item[]>([]),[stock,setStock]=useState<Record<string,number>>({}),[warehouse,setWarehouse]=useState(''),[err,setErr]=useState(''),[loading,setLoading]=useState(true);
 const [mode,setMode]=useState<'return'|'refund'|null>(null),[rid,setRid]=useState(''),[itemId,setItemId]=useState(''),[amount,setAmount]=useState(''),[reference,setReference]=useState(''),[reason,setReason]=useState(''),[date,setDate]=useState(today),[method,setMethod]=useState('bank_transfer'),[confirmed,setConfirmed]=useState(false),[key,setKey]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{setLoading(true);setErr('');try{
  const r=await supabase.from('erp_supplier_returns').select('*,erp_supplier_refunds(*)').eq('si_id',invoice.id).order('created_at',{ascending:false});if(r.error)throw r.error;setRows(r.data??[]);
  if(invoice.grn_id){
   const g=await supabase.from('goods_receipts').select('warehouse_id,warehouses(name)').eq('id',invoice.grn_id).single();if(g.error)throw g.error;
   const wh=g.data.warehouse_id;setWarehouse((g.data.warehouses as unknown as {name:string}|null)?.name??'—');
   const [i,s]=await Promise.all([supabase.from('goods_receipt_items').select('id,variant_id,description,quantity_received,unit_cost_usd,product_variants(sku)').eq('grn_id',invoice.grn_id),supabase.from('inventory').select('variant_id,quantity_on_hand,quantity_reserved').eq('warehouse_id',wh)]);
   if(i.error||s.error)throw i.error??s.error;setItems((i.data??[]) as unknown as Item[]);setStock(Object.fromEntries((s.data??[]).map(x=>[x.variant_id,Number(x.quantity_on_hand)-Number(x.quantity_reserved)])));
  }
 }catch{setErr(ar?'تعذر تحميل المرتجعات أو رصيد المستودع.':'Unable to load returns or warehouse stock.');}finally{setLoading(false);}};
 useEffect(()=>{void load();},[invoice.id,ar]);
 const open=(m:'return'|'refund',id='')=>{setMode(m);setRid(id);setItemId('');setAmount('');setReference('');setReason('');setDate(today());setConfirmed(false);setKey(crypto.randomUUID());setErr('');};
 const item=items.find(i=>i.id===itemId),row=rows.find(r=>r.id===rid);
 const max=item?Math.max(0,Math.min(item.quantity_received-rows.filter(r=>r.grn_item_id===item.id).reduce((a,b)=>a+Number(b.quantity),0),stock[item.variant_id]??0)):0;
 const remaining=(r:Return)=>Math.max(0,Number(r.refund_due_qar)-r.erp_supplier_refunds.reduce((a,b)=>a+Number(b.amount_qar),0));
 const credit=item?Number(amount||0)*item.unit_cost_usd*invoice.exchange_rate:0;
 const valid=confirmed&&!!reference.trim()&&!!date&&Number(amount)>0&&(mode==='return'?!!item&&Number(amount)<=max&&!!reason.trim():!!row&&Number(amount)<=remaining(row));
 const submit=async()=>{if(!valid||busy)return;setBusy(true);setErr('');try{
  const response=mode==='return'?await supabase.rpc('erp_post_supplier_return',{p_id:key,p_si_id:invoice.id,p_grn_item_id:itemId,p_quantity:Number(amount),p_credit_reference:reference,p_reason:reason,p_date:date,p_confirm:true}):await supabase.rpc('erp_record_supplier_refund',{p_id:key,p_return_id:rid,p_amount:Number(amount),p_method:method,p_date:date,p_reference:reference,p_confirm:true});
  if(response.error)throw response.error;setMode(null);await load();onPosted();
 }catch(e){const m=String((e as {message?:string}).message??'');setErr(m.includes('MIXED_COST')?(ar?'تكلفة المخزون مختلفة عن تكلفة الاستلام؛ يلزم تسوية محاسبية قبل الإرجاع.':'Mixed inventory cost; accounting reconciliation required.'):m.includes('UNVERIFIED')?(ar?'الفاتورة غير مرتبطة باستلام وقيد مؤكدين.':'Invoice lacks verified receipt and journal.'):m.includes('EXCEEDS')||m.includes('UNAVAILABLE')?(ar?'الكمية أو القيمة تتجاوز المتاح.':'Quantity or amount exceeds available balance.'):(ar?'تعذر الترحيل. راجع الصلاحيات والبيانات.':'Posting failed. Check permissions and details.'));}finally{setBusy(false);}};
 const button='rounded-lg bg-erp-primary px-4 py-2 text-white text-sm disabled:opacity-50';
 return <section className="bg-white rounded-xl border border-erp-border p-4 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{ar?'مرتجعات المورد واسترداد المدفوعات':'Supplier returns & refunds'}</h2>{allowed&&invoice.grn_id&&invoice.journal_entry_id&&invoice.currency==='QAR'&&<button disabled={loading} className={button} onClick={()=>open('return')}>{ar?'مرتجع جديد':'New return'}</button>}</div>
  {!invoice.grn_id&&<p className="text-sm text-erp-muted">{ar?'يتطلب المرتجع إذن استلام مرتبطًا ومؤكدًا.':'Returns require a confirmed linked goods receipt.'}</p>}
  {err&&!mode&&<p role="alert" className="text-red-700 text-sm">{err}</p>}
  <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr>{(ar?['مرجع الإشعار','الكمية','قيمة المرتجع','خصم المستحق','المطلوب استرداده','المتبقي للاسترداد','الإجراءات']:['Credit reference','Qty','Credit','AP reduction','Refund due','Refund remaining','Actions']).map(h=><th key={h} className="text-start p-2 bg-gray-50">{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-b border-erp-border"><td className="p-2">{r.credit_reference}</td><td className="p-2">{r.quantity}</td><td className="p-2">{fmtQAR(r.credit_qar)}</td><td className="p-2">{fmtQAR(r.ap_credit_qar)}</td><td className="p-2">{fmtQAR(r.refund_due_qar)}</td><td className="p-2">{fmtQAR(remaining(r))}</td><td className="p-2">{hasPermission('finance','approve')&&remaining(r)>0&&<button className="text-erp-primary underline" onClick={()=>open('refund',r.id)}>{ar?'تسجيل الاسترداد':'Record refund'}</button>}{r.erp_supplier_refunds.map(f=><div className="text-xs text-erp-muted" key={f.id}>{f.payment_date} · {fmtQAR(f.amount_qar)} · {f.bank_reference}</div>)}</td></tr>)}</tbody></table></div>
  {!loading&&!rows.length&&<p className="text-sm text-erp-muted">{ar?'لا توجد مرتجعات':'No returns'}</p>}
  <Drawer open={!!mode} onClose={()=>{if(!busy)setMode(null);}} title={mode==='return'?(ar?'مرتجع مرتبط بالفاتورة':'Invoice-linked return'):(ar?'استرداد فعلي':'Actual refund')} footer={<button className={button} disabled={!valid||busy} onClick={submit}>{ar?'اعتماد وترحيل':'Approve & post'}</button>}>
   <div className="space-y-3">{err&&<p role="alert" className="text-red-700">{err}</p>}
    {mode==='return'?<>
     <p className="text-sm">{ar?'المستودع: ':'Warehouse: '}{warehouse}</p>
     <FormField as="select" label={ar?'صنف إذن الاستلام':'Receipt item'} value={itemId} onChange={e=>{setItemId(e.target.value);setAmount('');}}><option value="">—</option>{items.map(i=><option key={i.id} value={i.id}>{i.product_variants?.sku??i.description} ({i.quantity_received})</option>)}</FormField>
     <FormField label={ar?'كمية المرتجع':'Return quantity'} type="number" min="0.001" max={max} step="0.001" value={amount} onChange={e=>setAmount(e.target.value)} hint={(ar?'المتاح: ':'Available: ')+max}/>
     <p className="text-sm">{ar?'قيمة المرتجع: ':'Credit: '}{fmtQAR(credit)} · {ar?'خصم المستحق: ':'AP reduction: '}{fmtQAR(Math.min(credit,invoice.amount_due))} · {ar?'قابل للاسترداد: ':'Refund due: '}{fmtQAR(Math.max(0,credit-invoice.amount_due))}</p>
     <FormField as="textarea" label={ar?'سبب المرتجع':'Reason'} value={reason} onChange={e=>setReason(e.target.value)}/>
    </>:<>
     <FormField label={ar?'المبلغ المسترد (ر.ق)':'Refund received (QAR)'} type="number" min="0.001" max={row?remaining(row):0} step="0.001" value={amount} onChange={e=>setAmount(e.target.value)}/>
     <FormField as="select" label={ar?'طريقة الاسترداد':'Method'} value={method} onChange={e=>setMethod(e.target.value)}><option value="bank_transfer">{ar?'تحويل بنكي':'Bank transfer'}</option><option value="cash">{ar?'نقدي':'Cash'}</option></FormField>
    </>}
    <FormField label={mode==='return'?(ar?'رقم إشعار دائن المورد':'Supplier credit memo reference'):(ar?'مرجع التحويل أو إيصال القبض':'Bank/receipt reference')} value={reference} onChange={e=>setReference(e.target.value)}/>
    <FormField type="date" label={ar?'التاريخ':'Date'} value={date} max={today()} onChange={e=>setDate(e.target.value)}/>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{mode==='return'?(ar?'أؤكد تسليم الصنف فعليًا للمورد وتطابق الإشعار الدائن والدفعة الأصلية.':'I confirm actual goods return and verified supplier credit memo and original lot.'):(ar?'أؤكد وصول المبلغ فعليًا ومراجعة إثبات القبض.':'I confirm actual receipt and verified payment evidence.')}</label>
   </div>
  </Drawer>
 </section>;
}
