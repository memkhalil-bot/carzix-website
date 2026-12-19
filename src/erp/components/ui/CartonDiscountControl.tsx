import {calculateCartonPolicy} from '../../lib/cartonDiscount';
type Props={isAr:boolean;wholesale:boolean;enabled:boolean;onChange:(enabled:boolean)=>void;policy:ReturnType<typeof calculateCartonPolicy>};
export function CartonDiscountControl({isAr,wholesale,enabled,onChange,policy}:Props){
 const restricted=policy.cartons>50;
 const available=wholesale&&policy.ready&&!restricted;
 return <div className="space-y-2 rounded-lg border border-erp-border p-3 text-sm">
  <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} disabled={!enabled&&!available} onChange={e=>onChange(e.target.checked)}/><span className="font-medium">{isAr?'تطبيق سياسة خصم الكراتين تلقائيًا':'Apply carton quantity discount'}</span></label>
  {!wholesale?<p className="text-xs text-erp-muted">{isAr?'السياسة مخصصة للعملاء في قائمة الجملة. يمكنك إدخال الخصم اليدوي.':'Quantity policy uses the Wholesale customer tier. Manual discount remains available.'}</p>:!policy.ready?<p className="text-xs text-amber-800">{isAr?'حدد كل الأصناف وعدد العبوات لكل كرتونة في سياسات الخصومات.':'Select all products and configure units per carton under Discount policies.'}</p>:<p>{isAr?'إجمالي الكراتين الكاملة: ':'Complete cartons: '}{policy.cartons} · {isAr?'الخصم: ':'Discount: '}{policy.tier?.discount??0}%</p>}
  {wholesale&&restricted&&<p className="text-xs text-amber-800">{isAr?'هذه الشريحة تحتاج تحقق المقدم أو شروط الإدارة. استخدم الخصم اليدوي بعد الموافقة.':'This band requires deposit verification or management terms. Use manual discount after approval.'}</p>}
  {enabled&&!available&&<p role="alert" className="text-xs text-red-700">{isAr?'لا يمكن الحفظ بهذه السياسة حاليًا. عدّل الكميات أو ألغِ السياسة.':'Cannot save with this policy. Change the quantities or turn off the policy.'}</p>}
 </div>;
}
