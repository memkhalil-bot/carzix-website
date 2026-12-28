import { supabase } from '../lib/supabase';

export interface SupplierAdvance {
  id: string; advance_number: string; po_id: string; supplier_id: string;
  amount: number; currency: 'QAR'|'USD'; exchange_rate: number; amount_qar: number;
  applied_qar: number; remaining_qar: number; method: 'cash'|'bank_transfer';
  payment_date: string; bank_reference: string; journal_entry_id: string | null;
}
export interface SupplierAdvanceApplication {
  id: string; advance_id: string; si_id: string; application_date: string; amount_qar: number; journal_entry_id:string;
}
export async function resolveAdvancePO(poId?: string|null, grnId?: string|null): Promise<string|null> {
  if (poId) return poId;
  if (!grnId) return null;
  const { data,error }=await supabase.from('goods_receipts').select('po_id').eq('id',grnId).single();
  if(error) throw error;
  return data?.po_id ?? null;
}
export async function fetchSupplierAdvances(poId: string): Promise<SupplierAdvance[]> {
  const {data,error}=await supabase.from('supplier_advances').select('*').eq('po_id',poId).order('payment_date',{ascending:false});
  if(error) throw error;
  return (data??[]) as SupplierAdvance[];
}
export async function fetchAdvanceApplications(invoiceId:string): Promise<SupplierAdvanceApplication[]> {
  const {data,error}=await supabase.from('supplier_advance_applications').select('*').eq('si_id',invoiceId).order('application_date',{ascending:false});
  if(error) throw error;
  return (data??[]) as SupplierAdvanceApplication[];
}
export async function recordAdvance(args:{id:string;poId:string;amount:number;currency:'QAR'|'USD';method:'cash'|'bank_transfer';date:string;reference:string}) {
  const {error}=await supabase.rpc('record_supplier_advance',{p_id:args.id,p_po_id:args.poId,p_amount:args.amount,p_currency:args.currency,p_method:args.method,p_date:args.date,p_reference:args.reference});
  if(error) throw error;
}
export async function applyAdvance(args:{id:string;advanceId:string;invoiceId:string;amount:number;date:string}) {
  const {error}=await supabase.rpc('apply_supplier_advance',{p_id:args.id,p_advance_id:args.advanceId,p_si_id:args.invoiceId,p_amount_qar:args.amount,p_date:args.date});
  if(error) throw error;
}
export function advanceError(e:unknown,ar:boolean) {
  const msg=typeof e==='object'&&e&&'message' in e?String(e.message):String(e);
  const errors:Record<string,[string,string]>={
    ADVANCE_FORBIDDEN:['تحتاج صلاحية تسجيل واعتماد مالي.','Finance create and approve permissions are required.'],
    ADVANCE_DUPLICATE_REFERENCE:['مرجع الدفع مسجل من قبل لهذا الطلب والتاريخ.','Payment reference already exists for this order and date.'],
    ADVANCE_INVALID:['تحقق من المبلغ والتاريخ والمرجع.','Check amount, date and reference.'],
    ADVANCE_PO_INVALID:['أمر الشراء غير صالح للدفعة المقدمة.','This order is not eligible for an advance.'],
    ADVANCE_USE_POSTED_INVOICE:['توجد فاتورة مرحلة لهذا الطلب. سجل الدفع من الفاتورة.','A posted invoice exists for this order. Pay from the invoice.'],
    ADVANCE_FX_REVIEW_REQUIRED:['اختلاف العملة أو سعر الصرف يحتاج مراجعة محاسبية؛ لم يُرحّل أي مبلغ.','Currency or FX mismatch requires accounting review; nothing was posted.'],
    ADVANCE_EXCEEDS_ORDER:['إجمالي الدفعات يتجاوز قيمة أمر الشراء.','Total advances exceed the purchase order.'],
    ADVANCE_WRONG_ORDER:['الدفعة ليست لنفس المورد وأمر الشراء.','Advance belongs to a different supplier or order.'],
    ADVANCE_INVOICE_NOT_POSTED:['يجب ترحيل الفاتورة والدفعة قبل التسوية.','Invoice and advance must be posted before settlement.'],
    ADVANCE_EXCEEDS_BALANCE:['المبلغ يتجاوز رصيد الدفعة أو رصيد الفاتورة.','Amount exceeds the advance or invoice balance.'],
    ADVANCE_REQUEST_CONFLICT:['الطلب سبق تسجيله ببيانات مختلفة. حدّث الشاشة قبل المحاولة.','Request already exists with different details. Refresh before retrying.'],
  };
  const key=Object.keys(errors).find(k=>msg.includes(k));
  return key?errors[key][ar?0:1]:ar?'تعذر تحميل أو تسجيل الدفعة المقدمة. تحقق من الاتصال والصلاحيات.':'Unable to load or record advance. Check connectivity and permissions.';
}
