import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchAllPrices, fetchAllVariants, fetchPriceTiers, savePriceDrafts, approvePrice, createPriceTier } from '../../api/products';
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
  const template = () => {
    const rows = variants.flatMap(v => tiers.map(t => ({sku:v.sku,tier:t.name,price:current(v.id,t.id)?.unit_price ?? ''})));
    const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Prices'); XLSX.writeFile(wb,'CARZIX-price-list.xlsx');
  };
  const importFile = async (file: File) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const rows = XLSX.utils.sheet_to_json<{sku?:string;tier?:string;price?:number|string}>(wb.Sheets[wb.SheetNames[0]], {defval:''});
      const result: Record<string,Draft> = {};
      rows.forEach((r,i) => {
        if(String(r.price ?? '').trim()==='') return;
        const v = variants.find(x=>x.sku===String(r.sku).trim()), t=tiers.find(x=>x.name===String(r.tier).trim());
        const n=Number(r.price);
        if(!v||!t||!Number.isFinite(n)||n<0) throw new Error((ar?'صف غير صالح: ':'Invalid row: ')+(i+2));
        const k=key(v.id,t.id);
        if(result[k]) throw new Error((ar?'صف مكرر: ':'Duplicate row: ')+(i+2));
        result[k]={variant_id:v.id,price_tier_id:t.id,unit_price:n,effective_from:today};
      });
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
        <thead className="bg-slate-100 dark:bg-slate-800"><tr><th className="p-3 text-start">SKU</th><th className="p-3 text-start">{ar?'المنتج':'Product'}</th>{tiers.map(t=><th key={t.id} className="p-3 text-start">{ar?t.name_ar||t.name:t.name}</th>)}</tr></thead>
        <tbody>{variants.map(v=><tr key={v.id} className="border-t border-erp-border"><td className="p-3">{v.sku}</td><td className="p-3">{ar?v.products.name_ar||v.products.name:v.products.name} — {v.size}</td>{tiers.map(t=>{const pr=current(v.id,t.id), d=drafts[key(v.id,t.id)];return <td key={t.id} className="p-3"><input aria-label={v.sku+' '+t.name} type="number" min="0" step="0.01" disabled={!canEdit||busy} value={d?.unit_price??pr?.unit_price??''} onChange={e=>edit(v.id,t.id,e.target.value)} className="w-28 border border-erp-border rounded p-1.5 bg-transparent"/><div className="text-xs mt-1">{d?<span className="text-amber-700">{ar?'تعديل غير محفوظ':'Unsaved'}</span>:pr?(pr.is_approved?<span className="text-green-700">{ar?'معتمد':'Approved'}</span>:<span className="text-amber-700">{ar?'مسودة':'Draft'} {canApprove&&employee&&<button disabled={busy} className="text-erp-primary underline" onClick={()=>void perform(()=>approvePrice(pr.id,employee.id))}>{ar?'اعتماد':'Approve'}</button>}</span>):'—'}</div></td>;})}</tr>)}</tbody>
      </table></div>}
    </div>
  </Shell>;
}
