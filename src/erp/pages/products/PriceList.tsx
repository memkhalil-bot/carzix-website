import { useEffect, useState } from 'react';
import { Pencil, Save, Trash2, X, Check } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import * as XLSX from 'xlsx';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchAllPrices, fetchAllVariants, fetchPriceTiers, savePriceMatrix, deletePriceRecords, approvePrice, createPriceTier } from '../../api/products';
import { supabase } from '../../lib/supabase';


type Draft = { variant_id: string; price_tier_id: string; unit_price: number; effective_from: string };
type EditableDraft = Omit<Draft,'unit_price'> & { unit_price: number | '' };
type Price = Draft & { id: string; is_approved: boolean; effective_to?: string | null };
export function PriceList() {
  const { isAr: ar } = useLang();
  const { employee, hasPermission } = useAuth();
  const canEdit = hasPermission('finance', 'edit');
  const canApprove = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
  const [tiers, setTiers] = useState<Awaited<ReturnType<typeof fetchPriceTiers>>>([]);
  const [prices, setPrices] = useState<Price[]>([]);
  const [drafts, setDrafts] = useState<Record<string, EditableDraft>>({});
  const [editing,setEditing]=useState<Set<string>>(new Set());
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const [deleteTarget,setDeleteTarget]=useState<{ids:string[];keys:string[];label:string}|null>(null);
  const [msg, setMsg] = useState('');
  const [costs,setCosts]=useState<Record<string,number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tierName, setTierName] = useState('');
  const [tierAr, setTierAr] = useState('');
  const key = (v: string, t: string) => v + ':' + t;
  const load = async () => {
    setLoading(true);
    try {
      const [v,t,p] = await Promise.all([fetchAllVariants(),fetchPriceTiers(),fetchAllPrices()]);
      setVariants(v); setTiers(t.filter(x => x.is_active !== false)); setPrices(p as unknown as Price[]);
      setCosts({});
      if(hasPermission('inventory','view')&&hasPermission('finance','view')){
        const [stock,settings]=await Promise.all([supabase.rpc('erp_stock_overview'),supabase.from('company_settings').select('usd_to_qar_rate').limit(1).maybeSingle()]);
        const rate=Number(settings.data?.usd_to_qar_rate);
        if(!stock.error&&!settings.error&&Number.isFinite(rate)&&rate>0){
          const totals:Record<string,{qty:number;value:number}>={};
          for(const r of stock.data??[]){const qty=Number(r.quantity_on_hand),cost=Number(r.average_cost_usd);if(qty>0&&Number.isFinite(cost)&&cost>0){const e=totals[r.variant_id]??{qty:0,value:0};e.qty+=qty;e.value+=qty*cost*rate;totals[r.variant_id]=e;}}
          setCosts(Object.fromEntries(Object.entries(totals).map(([id,v])=>[id,v.value/v.qty])));
        }
      }
    } catch(e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qatar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const current = (v: string,t: string) => prices.filter(p => p.variant_id === v && p.price_tier_id === t && p.effective_from <= today && (!p.effective_to || p.effective_to >= today)).sort((a,b) => b.effective_from.localeCompare(a.effective_from))[0];
  const edit = (v: string,t: string,value: string) => {
    setMsg('');
    setDrafts(prev => { const next = {...prev}; const k = key(v,t); if(value==='') next[k]={variant_id:v,price_tier_id:t,unit_price:'',effective_from:today}; else { const n=Number(value); if(Number.isFinite(n)&&n>=0) next[k]={variant_id:v,price_tier_id:t,unit_price:n,effective_from:today}; } return next; });
  };
  const margin=(cost:number|undefined,price:number|''|undefined)=>cost==null||price==null||price===''||price<=0?'':Number(((price-cost)/price*100).toFixed(2));
  const template = () => {
    const rows=variants.map(v=>{
      const row:Record<string,string|number>={SKU:v.sku,'اسم المنتج عربي':v.products.name_ar??'','Product Name':v.products.name,'Unit':v.size,'Cost QAR':costs[v.id]==null?'':Number(costs[v.id].toFixed(2))};
      for(const t of tiers)row[t.name+' QAR']=current(v.id,t.id)?.unit_price??'';
      for(const t of tiers)row[t.name+' Margin %']=margin(costs[v.id],current(v.id,t.id)?.unit_price);
      return row;
    });
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Price Matrix');XLSX.writeFile(wb,'CARZIX-price-list.xlsx');
  };
  const importFile = async (file: File) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const rows=XLSX.utils.sheet_to_json<Record<string,string|number>>(wb.Sheets[wb.SheetNames[0]],{defval:''});
      const result:Record<string,Draft>={};
      const add=(sku:string,tier:string,raw:string|number|undefined,row:number)=>{
        if(String(raw??'').trim()==='')return;
        const v=variants.find(x=>x.sku===sku.trim()),t=tiers.find(x=>x.name===tier.trim());
        const n=Number(raw);
        if(!v||!t||!Number.isFinite(n)||n<=0)throw new Error((ar?'صف أو سعر غير صالح: ':'Invalid row or price: ')+row);
        const k=key(v.id,t.id);if(result[k])throw new Error((ar?'صف مكرر: ':'Duplicate row: ')+row);
        result[k]={variant_id:v.id,price_tier_id:t.id,unit_price:n,effective_from:today};
      };
      rows.forEach((r,i)=>{
        if(Object.prototype.hasOwnProperty.call(r,'tier'))add(String(r.sku??r.SKU??''),String(r.tier),r.price,i+2);
        else for(const t of tiers)add(String(r.SKU??r.sku??''),t.name,r[t.name+' QAR'],i+2);
      });
      if(!Object.keys(result).length)throw new Error(ar?'لا توجد أسعار صالحة. استخدم قالب Excel المصدّر.':'No valid prices. Use the exported Excel template.');
      setDrafts(prev=>({...prev,...result}));setEditing(prev=>new Set([...prev,...Object.values(result).map(x=>x.variant_id)])); setMsg(ar?`تمت معاينة ${Object.keys(result).length} سعر. اضغط حفظ الأسعار للتأكيد.`:`${Object.keys(result).length} prices previewed. Save prices to confirm.`);
    } catch(e) {setMsg(e instanceof Error?e.message:String(e));}
  };
  const perform = async (action:()=>Promise<void>) => {setBusy(true);setMsg('');try {await action();await load();}catch(e){setMsg(e instanceof Error?e.message:String(e));}finally{setBusy(false);}};
  const rowDrafts=(ids:Set<string>)=>Object.values(drafts).filter(d=>ids.has(d.variant_id));
  const save = async (items:EditableDraft[]) => {
    if (!canEdit||busy||!items.length)return;
    if(items.some(d=>d.unit_price===''||!Number.isFinite(d.unit_price)||Number(d.unit_price)<=0||Math.abs(Number(d.unit_price)*1000-Math.round(Number(d.unit_price)*1000))>0.00001)){setMsg(ar?'أدخل سعرًا أكبر من صفر (بحد أقصى 3 منازل عشرية)، أو استخدم الحذف.':'Enter a positive price (up to 3 decimals), or use Delete.');return;}
    await perform(async()=>{
      await savePriceMatrix(items.map(d=>({...d,unit_price:Number(d.unit_price)})),canApprove?employee?.id:undefined);
      setDrafts(prev=>{const next={...prev};for(const d of items)delete next[key(d.variant_id,d.price_tier_id)];return next;});
      setEditing(prev=>{const next=new Set(prev);for(const d of items)next.delete(d.variant_id);return next;});
      setMsg(canApprove?(ar?'تم حفظ الأسعار واعتمادها.':'Prices saved and approved.'):(ar?'تم حفظ الأسعار للمراجعة.':'Prices saved for approval.'));
    });
  };
  const cancelRow=(id:string)=>{
    setDrafts(prev=>Object.fromEntries(Object.entries(prev).filter(([,d])=>d.variant_id!==id)));
    setEditing(prev=>{const next=new Set(prev);next.delete(id);return next;});
  };
  const activePrices=(ids:Set<string>,tierId?:string)=>prices.filter(p=>ids.has(p.variant_id)&&tiers.some(t=>t.id===p.price_tier_id)&&(!tierId||p.price_tier_id===tierId)&&p.effective_from<=today&&(!p.effective_to||p.effective_to>=today));
  const askDelete=(ids:Set<string>,tierId?:string)=>{
    const records=activePrices(ids,tierId);
    const keys=[...new Set([...records.map(p=>key(p.variant_id,p.price_tier_id)),...Object.values(drafts).filter(d=>ids.has(d.variant_id)&&(!tierId||d.price_tier_id===tierId)).map(d=>key(d.variant_id,d.price_tier_id))])];
    if(!records.length&&!keys.length)return;
    setDeleteTarget({ids:records.map(p=>p.id),keys,label:tierId?(ar?'السعر المحدد':'Selected price'):(ar?'أسعار الصفوف المحددة':'Selected rows’ prices')});
  };
  const confirmDelete=async()=>{
    if(!deleteTarget||busy||!canApprove||!canEdit)return;
    const target=deleteTarget;
    await perform(async()=>{
      await deletePriceRecords(target.ids);
      setDrafts(prev=>Object.fromEntries(Object.entries(prev).filter(([k])=>!target.keys.includes(k))));
      setDeleteTarget(null);setSelected(new Set());
      setMsg(ar?'تم حذف الأسعار المحددة.':'Selected prices deleted.');
    });
  };
  const actionClass='inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium border border-erp-border disabled:opacity-40';
  return <Shell title={ar?'قوائم الأسعار':'Price lists'}>
    <div className="space-y-4">
      {msg && <p role="status" className="rounded-lg bg-slate-100 dark:bg-slate-800 p-3 text-sm">{msg}</p>}
      <div className="flex flex-wrap gap-2 items-center">
        <button onClick={template} disabled={loading} className="border border-erp-border rounded-lg px-3 py-2 text-sm">{ar?'تصدير / قالب Excel':'Export / Excel template'}</button>
        {canEdit && <><label className="border border-erp-border rounded-lg px-3 py-2 text-sm cursor-pointer">{ar?'استيراد Excel':'Import Excel'}<input type="file" accept=".xlsx,.xls" className="hidden" disabled={busy||loading} onChange={e=>{const file=e.target.files?.[0];if(file) void importFile(file);e.target.value='';}} /></label>
          <button disabled={busy||!Object.keys(drafts).length} onClick={()=>void save(Object.values(drafts))} className="bg-erp-primary text-white rounded-lg px-3 py-2 text-sm disabled:opacity-50 inline-flex items-center gap-2"><Save size={16}/>{ar?'حفظ الأسعار':'Save prices'} ({Object.keys(drafts).length})</button></>}
      </div>
      {canEdit && <div className="flex flex-wrap gap-2 items-center">
        <input value={tierName} onChange={e=>setTierName(e.target.value)} placeholder={ar?'اسم القائمة بالإنجليزية':'English tier name'} className="border border-erp-border rounded-lg p-2 text-sm"/>
        <input value={tierAr} onChange={e=>setTierAr(e.target.value)} placeholder={ar?'اسم القائمة بالعربية':'Arabic tier name'} className="border border-erp-border rounded-lg p-2 text-sm"/>
        <button disabled={busy||!tierName.trim()||tiers.some(t=>t.name.toLowerCase()===tierName.trim().toLowerCase())} onClick={()=>void perform(async()=>{await createPriceTier(tierName,tierAr);setTierName('');setTierAr('');})} className="border border-erp-border rounded-lg px-3 py-2 text-sm disabled:opacity-50">{ar?'إضافة قائمة أسعار':'Add price tier'}</button>
      </div>}
      <p className="text-xs text-erp-muted">{ar?'الأسعار بالريال القطري لكل حجم. اختر تعديل ثم حفظ السعر. حفظ المالك أو المدير يعتمد السعر مباشرةً.':'QAR prices per variant. Edit and save prices. Owner/admin saves are immediately approved.'}</p>
      <div className="flex flex-wrap items-center justify-between text-sm text-erp-muted"><span>{ar?'عدد الأصناف:':'Products:'} {variants.length}</span>{canEdit&&<span>{ar?'الأسعار غير المحفوظة:':'Unsaved prices:'} {Object.keys(drafts).length}</span>}</div>
      <DataTable data={variants} keyField="id" loading={loading} stickyHeader defaultPageSize={10} selectedKeys={selected} onSelectionChange={setSelected}
        renderBulkActions={(keys)=> <>{canEdit&&<button className={actionClass} disabled={busy||!rowDrafts(keys).length} onClick={()=>void save(rowDrafts(keys))}><Save size={14}/>{ar?'حفظ المحدد':'Save selected'}</button>}{canApprove&&canEdit&&<button className={actionClass+' text-red-700 dark:text-red-300'} disabled={busy||(!activePrices(keys).length&&!rowDrafts(keys).length)} onClick={()=>askDelete(keys)}><Trash2 size={14}/>{ar?'حذف أسعار المحدد':'Delete selected prices'}</button>}</>}
        columns={([
        { key:'sku', header:'SKU', sortable:true },
        {key:'actions',header:ar?'الإجراءات':'Actions',hideable:false,render:v=>canEdit?<div className="flex flex-wrap gap-1 min-w-32">
          {editing.has(v.id)?<><button className={actionClass+' bg-erp-primary text-white'} disabled={busy||!rowDrafts(new Set([v.id])).length} onClick={()=>void save(rowDrafts(new Set([v.id])))}><Save size={14}/>{ar?'حفظ':'Save'}</button><button className={actionClass} disabled={busy} onClick={()=>cancelRow(v.id)}><X size={14}/>{ar?'إلغاء':'Cancel'}</button></>:<button className={actionClass} disabled={busy} onClick={()=>setEditing(prev=>new Set([...prev,v.id]))}><Pencil size={14}/>{ar?'تعديل':'Edit'}</button>}
          {canApprove&&<button className={actionClass+' text-red-700 dark:text-red-300'} disabled={busy||(!activePrices(new Set([v.id])).length&&!rowDrafts(new Set([v.id])).length)} onClick={()=>askDelete(new Set([v.id]))}><Trash2 size={14}/>{ar?'حذف الأسعار':'Delete prices'}</button>}
        </div>:'—'},
        { key:'products', header:ar?'المنتج':'Product', exportValue:v=> (ar?v.products.name_ar||v.products.name:v.products.name)+' — '+v.size, render:v=>(ar?v.products.name_ar||v.products.name:v.products.name)+' — '+v.size },
        { key:'cost', header:ar?'التكلفة (ر.ق)':'Cost QAR', align:'end', exportValue:v=>costs[v.id]??'', render:v=>costs[v.id]==null?'—':costs[v.id].toFixed(2) },
        ...tiers.map((t):Column<(typeof variants)[number]>=>({key:t.id,header:ar?t.name_ar||t.name:t.name,exportValue:v=>drafts[key(v.id,t.id)]?.unit_price??current(v.id,t.id)?.unit_price??'',render:v=>{const pr=current(v.id,t.id), d=drafts[key(v.id,t.id)];return <><input aria-label={v.sku+' '+t.name} type="number" min="0.001" step="0.001" readOnly={!editing.has(v.id)} disabled={!canEdit||busy} value={d?.unit_price??pr?.unit_price??''} onChange={e=>edit(v.id,t.id,e.target.value)} className="w-24 border border-erp-border rounded p-1.5 bg-white dark:bg-gray-900 text-erp-text dark:text-gray-100 read-only:bg-gray-50 dark:read-only:bg-gray-800"/><div className="text-xs mt-1 text-erp-muted">{margin(costs[v.id],d?.unit_price??pr?.unit_price)===''?'—':margin(costs[v.id],d?.unit_price??pr?.unit_price)+'%'}</div><div className="text-xs mt-1">{d?<span className="text-amber-700">{ar?'تعديل غير محفوظ':'Unsaved'}</span>:pr?(pr.is_approved?<span className="text-green-700">{ar?'معتمد':'Approved'}</span>:<span className="text-amber-700">{ar?'مسودة':'Draft'} {canApprove&&employee&&<button disabled={busy} className="inline-flex items-center gap-1 text-erp-primary underline" onClick={()=>void perform(()=>approvePrice(pr.id,employee.id))}><Check size={12}/>{ar?'اعتماد':'Approve'}</button>}</span>):'—'}</div>{canApprove&&canEdit&&(pr||d)&&<button type="button" title={ar?'حذف هذا السعر':'Delete this price'} aria-label={(ar?'حذف سعر ':'Delete price ')+(ar?t.name_ar||t.name:t.name)} disabled={busy} className="mt-1 inline-flex items-center gap-1 text-xs text-red-700 dark:text-red-300 hover:underline" onClick={()=>askDelete(new Set([v.id]),t.id)}><Trash2 size={13}/>{ar?'حذف':'Delete'}</button>}</>;}}))
      ] satisfies Column<(typeof variants)[number]>[])} />
      <ConfirmDialog open={!!deleteTarget} onClose={()=>setDeleteTarget(null)} onConfirm={confirmDelete} loading={busy} title={deleteTarget?.label??(ar?'حذف الأسعار':'Delete prices')} confirmLabel={ar?'حذف':'Delete'} message={ar?`حذف ${deleteTarget?.ids.length??0} سجل سعر سارٍ من القائمة وأي تعديل غير محفوظ متعلق به؟ لا يتم حذف المنتج أو الفواتير وعروض الأسعار السابقة.`:`Delete ${deleteTarget?.ids.length??0} active price records and related unsaved edits? Products and previous invoices and quotations are preserved.`}/>
    </div>
  </Shell>;
}
