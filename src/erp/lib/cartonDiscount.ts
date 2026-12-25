export const cartonTiers=[
 {min:1,max:5,discount:0,ar:'أفراد / تجزئة صغيرة',en:'Individuals / small retail'},
 {min:6,max:10,discount:5,ar:'محلات تجارية / تجزئة',en:'Retail shops'},
 {min:11,max:20,discount:8,ar:'موزعون صغار / ورش',en:'Small distributors / workshops'},
 {min:21,max:50,discount:12,ar:'شروط تعاقدية',en:'Contract terms'},
 {min:51,max:100,discount:15,ar:'مقدم 50%',en:'50% deposit'},
 {min:101,max:Infinity,discount:18,ar:'موافقة الإدارة وشروط خاصة',en:'Management approval and special terms'},
] as const;
export function cartonPolicyForCount(cartons:number) {
  return Number.isSafeInteger(cartons)&&cartons>0?cartonTiers.find(t=>cartons>=t.min&&cartons<=t.max):undefined;
}
export function validCartonSize(n:unknown):n is number {
  return typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=10000;
}
/** Combine repeated lines of the same SKU before counting complete cartons. Loose units
 * are not combined across different SKUs. Unknown packaging blocks policy calculation. */
export function calculateCartonPolicy(lines:{variant_id:string;quantity:number}[],variants:{id:string;units_per_carton?:number|null}[]) {
  const quantities=new Map<string,number>();
  if(!lines.length||lines.some(i=>!i.variant_id||!Number.isFinite(i.quantity)||i.quantity<=0||i.quantity>999999999))return {cartons:0,missing:[] as string[],tier:undefined,ready:false};
  for(const i of lines) quantities.set(i.variant_id,(quantities.get(i.variant_id)??0)+i.quantity);
  let cartons=0;const missing:string[]=[];
  for(const [id,qty] of quantities){const units=variants.find(v=>v.id===id)?.units_per_carton;if(!validCartonSize(units))missing.push(id);else cartons+=Math.floor(qty/units);}
  return {cartons,missing,tier:missing.length?undefined:cartonPolicyForCount(cartons),ready:missing.length===0};
}
