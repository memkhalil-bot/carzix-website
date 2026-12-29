import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { Plus, Ship } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { canAccessPath } from '../../lib/roleAccess';
import { supabase } from '../../lib/supabase';
import { ShipmentProfitPanel, type ShipmentProfit } from './ShipmentProfitPanel';
import { fmtDate, fmtQAR } from '../../lib/format';

interface Shipment {
 id:string; reference:string; container_number:string|null; expected_arrival:string|null; notes:string|null;
 purchase_orders:{id:string;number:string;status:string}[]; confirmed_receipts:number;
 order_total_qar:number|null; posted_invoice_qar:number|null; outstanding_qar:number|null; unused_advance_qar:number|null;
}
interface PO {id:string;po_number:string;supplier_name:string}
const emptyForm={reference:'',container:'',arrival:'',notes:'',ids:[] as string[]};
export function ShipmentRegistry(){
 const {lang,isAr:ar}=useLang(); const {hasPermission,employee}=useAuth();
 const [rows,setRows]=useState<Shipment[]>([]),[orders,setOrders]=useState<PO[]>([]);
 const [loading,setLoading]=useState(true),[open,setOpen]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const [form,setForm]=useState(emptyForm);
 const [profits,setProfits]=useState<ShipmentProfit[]>([]),[profitId,setProfitId]=useState<string|null>(null);
 const load=async()=>{setLoading(true);setError('');try{
   const result=await supabase.rpc('erp_shipment_overview');
   if(result.error)throw result.error;
   setRows(result.data??[]);
   if(hasPermission('finance','view')){const p=await supabase.rpc('erp_shipment_profit_summary');if(p.error)throw p.error;setProfits(p.data??[]);}
   if(hasPermission('procurement','create')){
    const po=await supabase.from('purchase_orders').select('id,po_number,supplier_name').eq('status','approved').order('po_number');
    if(po.error)throw po.error;
    const used=new Set((result.data as Shipment[]??[]).flatMap(s=>s.purchase_orders.map(p=>p.id)));
    setOrders((po.data??[]).filter(p=>!used.has(p.id)));
   }
 }catch(e){setError(String((e as {message?:string}).message??e));}finally{setLoading(false);}};
 useEffect(()=>{void load();},[]);
 const save=async()=>{if(saving||!form.reference.trim()||!form.ids.length||!hasPermission('procurement','create'))return;
 setSaving(true);setError('');try{const {error}=await supabase.rpc('erp_register_shipment',{p_reference:form.reference,p_container:form.container,p_expected:form.arrival||null,p_notes:form.notes,p_po_ids:form.ids});if(error)throw error;setOpen(false);setForm(emptyForm);await load();}catch(e){setError(String((e as {message?:string}).message??e));}finally{setSaving(false);}};
 const money=(value:number|null)=>value==null?'—':fmtQAR(Number(value));
 const columns:Column<Shipment>[]=[
  {key:'reference',header:ar?'مرجع الشحنة':'Shipment reference',render:r=><div className="font-semibold">{r.reference}<div className="text-xs text-erp-muted">{r.container_number??'—'}</div></div>},
  {key:'expected_arrival',header:ar?'الوصول المتوقع':'Expected arrival',render:r=>r.expected_arrival?fmtDate(r.expected_arrival):'—'},
  {key:'purchase_orders',header:ar?'أوامر الشراء':'Purchase orders',render:r=><div className="flex flex-wrap gap-2">{(r.purchase_orders??[]).map(p=>canAccessPath('/erp/procurement/purchase-orders/'+p.id,employee?.roles??[],hasPermission)?<Link key={p.id} href={'/erp/procurement/purchase-orders/'+p.id} className="text-erp-primary underline">{p.number}</Link>:<span key={p.id}>{p.number}</span>)}</div>},
  {key:'confirmed_receipts',header:ar?'أذون استلام مؤكدة':'Confirmed receipts'},
  ...(hasPermission('finance','view')?[
   {key:'order_total_qar',header:ar?'قيمة الطلبات':'Order value',render:(r:Shipment)=>money(r.order_total_qar)},
   {key:'posted_invoice_qar',header:ar?'فواتير مرحلة':'Posted invoices',render:(r:Shipment)=>money(r.posted_invoice_qar)},
   {key:'outstanding_qar',header:ar?'متبقي للمورد':'Supplier outstanding',render:(r:Shipment)=>money(r.outstanding_qar)},
   {key:'unused_advance_qar',header:ar?'دفعات مقدمة غير مسواة':'Unapplied advances',render:(r:Shipment)=>money(r.unused_advance_qar)}
  ]:[]),
  {key:'notes',header:ar?'ملاحظات':'Notes'},
  ...(hasPermission('finance','view')?[{key:'profit',header:ar?'ربحية موثقة':'Verified profitability',render:(r:Shipment)=><button className="text-erp-primary underline" onClick={()=>setProfitId(r.id)}>{money(profits.find(p=>p.id===r.id)?.gross_profit_qar??null)} · {ar?'التفاصيل':'Details'}</button>}]:[])
 ];
 return <Shell title={ar?'الشحنات والحاويات':'Shipments & containers'} icon={<Ship size={18}/>}>
 <div className="space-y-4">
 {error&&<div role="alert" className="bg-red-50 text-red-700 rounded p-3">{error}</div>}
 <div className="flex justify-between items-center flex-wrap gap-3">
 <p className="text-sm text-erp-muted">{ar?'متابعة الشحنات من أوامر الشراء والاستلام والفواتير المرحلة دون إنشاء قيود جديدة.':'Track shipments from purchase orders, receipts and posted invoices without duplicating journals.'}</p>
 {hasPermission('procurement','create')&&<button onClick={()=>{setForm(emptyForm);setOpen(true);}} className="bg-erp-primary text-white px-4 py-2 rounded-lg flex items-center gap-2"><Plus size={16}/>{ar?'شحنة جديدة':'New shipment'}</button>}
 </div>
 <DataTable columns={columns} data={rows} loading={loading} keyField="id" lang={lang}/>
 <p className="text-xs text-erp-muted">{ar?'يمكن ربط أكثر من أمر شراء بالشحنة. الربحية تُحسب للكميات ذات تخصيص موثّق فقط، ولا تمثل ربحًا نهائيًا للكونتينر.':'Multiple purchase orders can belong to a shipment. Profitability covers verified allocations only; not final container profit.'}</p>
 </div>
 <Drawer open={open} onClose={()=>setOpen(false)} title={ar?'شحنة جديدة':'New shipment'} footer={<button disabled={saving||!form.reference.trim()||!form.ids.length} onClick={save} className="bg-erp-primary text-white rounded-lg px-4 py-2 disabled:opacity-50">{ar?'حفظ':'Save'}</button>}>
 {error&&<div role="alert" className="text-red-600 p-2">{error}</div>}
 <div className="space-y-4">
 <FormField label={ar?'مرجع الشحنة':'Shipment reference'} required value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})}/>
 <FormField label={ar?'رقم الحاوية':'Container number'} value={form.container} onChange={e=>setForm({...form,container:e.target.value})}/>
 <FormField label={ar?'الوصول المتوقع':'Expected arrival'} type="date" value={form.arrival} onChange={e=>setForm({...form,arrival:e.target.value})}/>
 <FormField label={ar?'ملاحظات':'Notes'} as="textarea" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/>
 <div className="space-y-2"><p className="font-medium">{ar?'أوامر الشراء المعتمدة غير المرتبطة':'Unassigned approved purchase orders'}</p>
 {orders.length===0&&<p className="text-sm text-erp-muted">{ar?'لا توجد أوامر شراء معتمدة متاحة.':'No approved purchase orders available.'}</p>}
 {orders.map(p=><label key={p.id} className="flex items-center gap-2 p-2 border border-erp-border rounded"><input type="checkbox" checked={form.ids.includes(p.id)} onChange={e=>setForm(f=>({...f,ids:e.target.checked?[...f.ids,p.id]:f.ids.filter(id=>id!==p.id)}))}/>{p.po_number} — {p.supplier_name}</label>)}
 </div></div>
 </Drawer>
 <Drawer open={!!profitId} onClose={()=>setProfitId(null)} title={ar?'تكلفة وربحية الشحنة':'Shipment cost and profitability'}>{profitId&&<ShipmentProfitPanel key={profitId} id={profitId} ar={ar} canApprove={hasPermission('finance','approve')} summary={profits.find(p=>p.id===profitId)} onChanged={load}/>}</Drawer>
 </Shell>;
}
