import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchAllPrices, fetchAllVariants, fetchPriceTiers, savePriceDrafts, approvePrice, createPriceTier } from '../../api/products';
import { supabase } from '../../lib/supabase';
import { todayISO } from '../../lib/format';

type Draft = { variant_id: string; price_tier_id: string; unit_price: number; effective_from: string };
type Price = Draft & { id: string; is_approved: boolean; effective_to?: string | null };
export function PriceList() {
  const { isAr: ar } = useLang();
  const { employee, hasPermission } = useAuth();
  const canEdit = hasPermission('finance', 'edit');
  const canApprove = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
  const [tiers, setTiers] = useState<Awaited<ReturnType<typeof fetchPriceTiers>>>([]);
  const [prices, setPrices] = useState<Price[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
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
  const today = todayISO();
  const current = (v: string,t: string) => prices.filter(p => p.variant_id === v && p.price_tier_id === t && p.effective_from <= today && (!p.effective_to || p.effective_to >= today)).sort((a,b) => b.effective_from.localeCompare(a.effective_from))[0];
  const edit = (v: string,t: string,value: string) => {
    setMsg('');
    setDrafts(prev => { const next = {...prev}; const k = key(v,t); if (value === '') delete next[k]; else { const n=Number(value); if(Number.isFinite(n) && n>=0) next[k]={variant_id:v,price_tier_id:t,unit_price:n,effective_from:today}; } return next; });
  };
  const margin=(cost:number|undefined,price:number|undefined)=>cost==null||price==null||price<=0?'':Number(((price-cost)/price*100).toFixed(2));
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
      setDrafts(result); setMsg(ar?`تمت معاينة ${Object.keys(result).length} سعر. اضغط حفظ المسودات للتأكيد.`:`${Object.keys(result).length} prices previewed. Save drafts to confirm.`);
    } catch(e) {setMsg(e instanceof Error?e.message:String(e));}
  };
  const perform = async (action:()=>Promise<void>) => {setBusy(true);setMsg('');try {await action();await load();}catch(e){setMsg(e instanceof Error?e.message:String(e));}finally{setBusy(false);}};
  return <Shell title={ar?'قوائم الأسعار':'Price lists'}>
    <div className="space-y-4">
      {msg && <p role="status" className="rounded-lg bg-slate-100 dark:bg-slate-800 p-3 text-sm">{msg}</p>}
      <div className="flex flex-wrap gap-2 items-center">
        <button onClick={template} disabled={loading} className="border border-erp-border rounded-lg px-3 py-2 text-sm">{ar?'تصدير / قالب Excel':'Export / Excel template'}</button>
        {canEdit && <><label className="border border-erp-border rounded-lg px-3 py-2 text-sm cursor-pointer">{ar?'استيراد Excel':'Import Excel'}<input type="file" accept=".xlsx,.xls" className="hidden" disabled={busy||loading} onChange={e=>{const file=e.target.files?.[0];if(file) void importFile(file);e.target.value='';}} /></label>
          <button disabled={busy||!Object.keys(drafts).length} onClick={()=>void perform(async()=>{await savePriceDrafts(Object.values(drafts));setDrafts({});})} className="bg-erp-primary text-white rounded-lg px-3 py-2 text-sm disabled:opacity-50">{ar?'حفظ المسودات':'Save drafts'} ({Object.keys(drafts).length})</button></>}
      </div>
      {canEdit && <div className="flex flex-wrap gap-2 items-center">
        <input value={tierName} onChange={e=>setTierName(e.target.value)} placeholder={ar?'اسم القائمة بالإنجليزية':'English tier name'} className="border border-erp-border rounded-lg p-2 text-sm"/>
        <input value={tierAr} onChange={e=>setTierAr(e.target.value)} placeholder={ar?'اسم القائمة بالعربية':'Arabic tier name'} className="border border-erp-border rounded-lg p-2 text-sm"/>
        <button disabled={busy||!tierName.trim()||tiers.some(t=>t.name.toLowerCase()===tierName.trim().toLowerCase())} onClick={()=>void perform(async()=>{await createPriceTier(tierName,tierAr);setTierName('');setTierAr('');})} className="border border-erp-border rounded-lg px-3 py-2 text-sm disabled:opacity-50">{ar?'إضافة قائمة أسعار':'Add price tier'}</button>
      </div>}
      <p className="text-xs text-erp-muted">{ar?'الأسعار بالريال القطري لكل حجم. الحفظ ينشئ مسودة بتاريخ اليوم؛ الاعتماد خطوة مستقلة.':'QAR prices per variant. Saving creates a draft dated today; approval is separate.'}</p>
      {loading?<p>{ar?'جارٍ التحميل…':'Loading…'}</p>:<div className="overflow-x-auto rounded-xl border border-erp-border bg-white dark:bg-gray-900"><table className="w-full text-sm">
        <thead className="bg-slate-100 dark:bg-slate-800"><tr><th className="p-3 text-start">SKU</th><th className="p-3 text-start">{ar?'المنتج':'Product'}</th><th className="p-3 text-start">{ar?'التكلفة (ر.ق)':'Cost QAR'}</th>{tiers.map(t=><th key={t.id} className="p-3 text-start">{ar?t.name_ar||t.name:t.name}</th>)}</tr></thead>
        <tbody>{variants.map(v=><tr key={v.id} className="border-t border-erp-border"><td className="p-3">{v.sku}</td><td className="p-3">{ar?v.products.name_ar||v.products.name:v.products.name} — {v.size}</td><td className="p-3">{costs[v.id]==null?'—':costs[v.id].toFixed(2)}</td>{tiers.map(t=>{const pr=current(v.id,t.id), d=drafts[key(v.id,t.id)];return <td key={t.id} className="p-3"><input aria-label={v.sku+' '+t.name} type="number" min="0" step="0.01" disabled={!canEdit||busy} value={d?.unit_price??pr?.unit_price??''} onChange={e=>edit(v.id,t.id,e.target.value)} className="w-28 border border-erp-border rounded p-1.5 bg-transparent"/><div className="text-xs mt-1 text-erp-muted">{margin(costs[v.id],d?.unit_price??pr?.unit_price)===''?'—':margin(costs[v.id],d?.unit_price??pr?.unit_price)+'%'}</div><div className="text-xs mt-1">{d?<span className="text-amber-700">{ar?'تعديل غير محفوظ':'Unsaved'}</span>:pr?(pr.is_approved?<span className="text-green-700">{ar?'معتمد':'Approved'}</span>:<span className="text-amber-700">{ar?'مسودة':'Draft'} {canApprove&&employee&&<button disabled={busy} className="text-erp-primary underline" onClick={()=>void perform(()=>approvePrice(pr.id,employee.id))}>{ar?'اعتماد':'Approve'}</button>}</span>):'—'}</div></td>;})}</tr>)}</tbody>
      </table></div>}
    </div>
  </Shell>;
}
