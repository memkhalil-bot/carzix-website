import {useEffect,useState} from 'react';
import {fetchAllVariants,updateCartonSize} from '../../api/products';
import {useAuth} from '../../contexts/AuthContext';
import {cartonTiers as tiers,cartonPolicyForCount,validCartonSize} from '../../lib/cartonDiscount';
import {DataTable} from '../../components/ui/DataTable';
import {Shell} from '../../components/layout/Shell';
import {useLang} from '../../contexts/LangContext';
import {fmtQAR} from '../../lib/format';
export function DiscountPolicies(){
 const {isAr,lang}=useLang();
 const {employee}=useAuth();
 const canEdit=employee?.roles.some(r=>r==='owner'||r==='admin')??false;
 const [variants,setVariants]=useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
 const [changes,setChanges]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState<string|null>(null),[message,setMessage]=useState('');
 useEffect(()=>{fetchAllVariants().then(setVariants).catch(()=>setMessage(isAr?'تعذر تحميل الأصناف.':'Could not load variants.')).finally(()=>setLoading(false));},[]);
 const save=async(id:string)=>{
   const value=changes[id]?.trim();const n=value===''?null:Number(value);
   if(n!==null&&!validCartonSize(n)){setMessage(isAr?'أدخل عددًا صحيحًا من 1 إلى 10000.':'Enter a whole number from 1 to 10000.');return;}
   setSaving(id);setMessage('');
   try{await updateCartonSize(id,n);setVariants(old=>old.map(v=>v.id===id?{...v,units_per_carton:n}:v));setChanges(old=>{const next={...old};delete next[id];return next;});}
   catch(e){setMessage(String((e as {message?:string})?.message??e));}finally{setSaving(null);}
 };
 const [cartons,setCartons]=useState('1'),[price,setPrice]=useState('28'),[cost,setCost]=useState('');
 const qty=Number(cartons),unit=Number(price),c=Number(cost);
 const tier=cartonPolicyForCount(qty);
 const discounted=tier&&Number.isFinite(unit)&&unit>0?unit*(1-tier.discount/100):null;
 return <Shell title={isAr?'سياسات الخصومات':'Discount policies'}><div className="space-y-4">
 <p className="p-3 rounded-lg bg-amber-50 text-amber-900 text-sm">{isAr?'تُحسب الشرائح على مجموع الكراتين الكاملة من كل الأصناف باستخدام قائمة الجملة. اضبط عدد العبوات لكل حجم أولاً. الشرائح فوق 50 كرتونة تحتاج تحقق المقدم أو موافقة الإدارة.':'Bands use total complete cartons across SKUs at Wholesale prices. Configure packaging first. Bands above 50 cartons require verified deposit or management approval.'}</p>
 <DataTable data={[...tiers]} keyField="min" columns={[{key:'min',header:isAr?'الحد الأدنى':'Minimum',sortable:true},{key:'max',header:isAr?'الحد الأقصى':'Maximum',render:t=>Number.isFinite(t.max)?t.max:(isAr?'بلا حد':'Unlimited')},{key:'discount',header:isAr?'الخصم':'Discount',render:t=>t.discount+'%'},{key:isAr?'ar':'en',header:isAr?'الشروط':'Terms'}]} />
 <section className="space-y-3"><h2 className="font-semibold">{isAr?'عدد العبوات داخل الكرتونة':'Units per carton'}</h2><p className="text-sm text-erp-muted">{isAr?'اضبط العدد لكل SKU. الخانة الفارغة تعني أن التعبئة غير محددة؛ لا يطبق النظام خصم الكميات قبل إكمال البيانات.':'Set the count per SKU. Blank means packaging is unknown; quantity policy cannot apply until all selected SKUs are configured.'}</p>
 {message&&<p role="alert" className="text-sm text-red-700">{message}</p>}
 <DataTable data={variants} keyField="id" loading={loading} lang={lang} exportFilename="carton-configuration" columns={[
 {key:'sku',header:'SKU',sortable:true},
 {key:'products',header:isAr?'المنتج':'Product',render:v=>isAr?v.products.name_ar||v.products.name:v.products.name},
 {key:'size',header:isAr?'الحجم':'Size'},
 {key:'units_per_carton',header:isAr?'عبوات / كرتونة':'Units / carton',render:v=>canEdit?<input type="number" min="1" max="10000" step="1" aria-label={v.sku+(isAr?' عدد العبوات':' units per carton')} className="w-24 border border-erp-border rounded px-2 py-1" value={changes[v.id]??v.units_per_carton??''} onChange={e=>setChanges(old=>({...old,[v.id]:e.target.value}))}/>:v.units_per_carton??'—'},
 {key:'id',header:isAr?'الإجراءات':'Actions',render:v=>canEdit?<button disabled={saving!==null||changes[v.id]===undefined} onClick={()=>void save(v.id)} className="rounded px-3 py-1 bg-erp-primary text-white text-xs disabled:opacity-40">{saving===v.id?'…':isAr?'حفظ':'Save'}</button>:null}
 ]}/>
 </section>
 <section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4"><h2 className="font-semibold">{isAr?'محاكاة الخصم وهامش الربح':'Discount and margin simulation'}</h2><div className="grid md:grid-cols-3 gap-3 my-3">
 <label>{isAr?'عدد الكراتين':'Cartons'}<input className="mt-1 block w-full border rounded p-2" type="number" min="1" step="1" value={cartons} onChange={e=>setCartons(e.target.value)}/></label>
 <label>{isAr?'سعر الجملة للوحدة (ر.ق)':'Wholesale unit price QAR'}<input className="mt-1 block w-full border rounded p-2" type="number" min="0" value={price} onChange={e=>setPrice(e.target.value)}/></label>
 <label>{isAr?'تكلفة الوحدة (ر.ق)':'Unit cost QAR'}<input className="mt-1 block w-full border rounded p-2" type="number" min="0" value={cost} onChange={e=>setCost(e.target.value)}/></label>
 </div><div className="grid grid-cols-3 gap-3 text-sm"><div>{isAr?'الخصم':'Discount'}<strong className="block">{tier?tier.discount+'%':'—'}</strong></div><div>{isAr?'بعد الخصم':'After discount'}<strong className="block">{discounted==null?'—':fmtQAR(discounted)}</strong></div><div>{isAr?'هامش الربح':'Margin'}<strong className="block">{discounted!=null&&discounted>0&&cost.trim()&&Number.isFinite(c)&&c>=0?((discounted-c)/discounted*100).toFixed(2)+'%':'—'}</strong></div></div>
 {tier&&<p className="mt-3 text-sm">{isAr?tier.ar:tier.en}</p>}</section></div></Shell>;
}