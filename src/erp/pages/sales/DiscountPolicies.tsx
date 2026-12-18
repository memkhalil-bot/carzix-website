import {useState} from 'react';
import {Shell} from '../../components/layout/Shell';
import {useLang} from '../../contexts/LangContext';
import {fmtQAR} from '../../lib/format';
const tiers=[{min:1,max:5,discount:0,ar:'أفراد / تجزئة صغيرة',en:'Individuals / small retail'},{min:6,max:10,discount:5,ar:'محلات تجارية',en:'Retail shops'},{min:11,max:20,discount:8,ar:'موزعون صغار / ورش',en:'Small distributors / workshops'},{min:21,max:50,discount:12,ar:'شروط تعاقدية',en:'Contract terms'},{min:51,max:100,discount:15,ar:'مقدم 50%',en:'50% deposit'},{min:101,max:Infinity,discount:18,ar:'موافقة الإدارة وشروط خاصة',en:'Management approval and special terms'}];
export function DiscountPolicies(){
 const {isAr}=useLang();
 const [cartons,setCartons]=useState('1'),[price,setPrice]=useState('28'),[cost,setCost]=useState('');
 const qty=Number(cartons),unit=Number(price),c=Number(cost);
 const tier=Number.isInteger(qty)&&qty>0?tiers.find(t=>qty>=t.min&&qty<=t.max):undefined;
 const discounted=tier&&Number.isFinite(unit)&&unit>0?unit*(1-tier.discount/100):null;
 return <Shell title={isAr?'سياسات الخصومات':'Discount policies'}><div className="space-y-4">
 <p className="p-3 rounded-lg bg-amber-50 text-amber-900 text-sm">{isAr?'مسودة سياسة الكميات — للمعاينة فقط. لا تطبق الخصم على المستندات حتى اعتماد طريقة احتساب الكراتين وربط العبوات.':'Draft quantity policy — preview only. Not applied to documents until carton conversion and discount basis are approved.'}</p>
 <div className="overflow-x-auto border border-erp-border rounded-xl bg-white text-gray-900"><table className="w-full text-sm"><thead><tr>{[isAr?'الحد الأدنى':'Minimum',isAr?'الحد الأقصى':'Maximum',isAr?'الخصم':'Discount',isAr?'الشروط':'Terms'].map(x=><th key={x} className="p-3 text-start">{x}</th>)}</tr></thead><tbody>{tiers.map(t=><tr key={t.min} className="border-t"><td className="p-3">{t.min}</td><td>{Number.isFinite(t.max)?t.max:(isAr?'بلا حد':'Unlimited')}</td><td>{t.discount}%</td><td>{isAr?t.ar:t.en}</td></tr>)}</tbody></table></div>
 <section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4"><h2 className="font-semibold">{isAr?'محاكاة الخصم وهامش الربح':'Discount and margin simulation'}</h2><div className="grid md:grid-cols-3 gap-3 my-3">
 <label>{isAr?'عدد الكراتين':'Cartons'}<input className="mt-1 block w-full border rounded p-2" type="number" min="1" step="1" value={cartons} onChange={e=>setCartons(e.target.value)}/></label>
 <label>{isAr?'سعر الجملة للوحدة (ر.ق)':'Wholesale unit price QAR'}<input className="mt-1 block w-full border rounded p-2" type="number" min="0" value={price} onChange={e=>setPrice(e.target.value)}/></label>
 <label>{isAr?'تكلفة الوحدة (ر.ق)':'Unit cost QAR'}<input className="mt-1 block w-full border rounded p-2" type="number" min="0" value={cost} onChange={e=>setCost(e.target.value)}/></label>
 </div><div className="grid grid-cols-3 gap-3 text-sm"><div>{isAr?'الخصم':'Discount'}<strong className="block">{tier?tier.discount+'%':'—'}</strong></div><div>{isAr?'بعد الخصم':'After discount'}<strong className="block">{discounted==null?'—':fmtQAR(discounted)}</strong></div><div>{isAr?'هامش الربح':'Margin'}<strong className="block">{discounted!=null&&discounted>0&&cost.trim()&&Number.isFinite(c)&&c>=0?((discounted-c)/discounted*100).toFixed(2)+'%':'—'}</strong></div></div>
 {tier&&<p className="mt-3 text-sm">{isAr?tier.ar:tier.en}</p>}</section></div></Shell>;
}