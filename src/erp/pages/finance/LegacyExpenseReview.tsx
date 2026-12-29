import { useEffect, useState } from 'react';
import { fetchChartOfAccounts, fetchExpenseCategories, expenseError } from '../../api/finance';
import type { ChartAccount, Expense } from '../../api/types';
import { supabase } from '../../lib/supabase';
import { fmtQAR } from '../../lib/format';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

export function LegacyExpenseReview({ expense, ar, onPosted }: { expense: Expense; ar: boolean; onPosted: () => Promise<void> }) {
 const [accounts,setAccounts]=useState<ChartAccount[]>([]);
 const [categories,setCategories]=useState<{id:string;name:string;name_ar:string;account_id:string|null;code:string;is_active:boolean}[]>([]);
 const [category,setCategory]=useState(expense.category_id??'');
 const [account,setAccount]=useState(expense.account_id??'');
 const [method,setMethod]=useState(['cash','bank_transfer'].includes(expense.method)?expense.method:'');
 const [description,setDescription]=useState(expense.description);
 const [reference,setReference]=useState(expense.reference??'');
 const [note,setNote]=useState('');
 const [checked,setChecked]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{Promise.all([fetchChartOfAccounts(),fetchExpenseCategories()]).then(([a,c])=>{
  const valid=a.filter(x=>x.is_active&&!x.is_control&&x.account_type==='expense'&&x.code!=='5000');
  setAccounts(valid);setCategories(c.filter(x=>x.is_active&&x.code!=='purchases'));
 }).catch(e=>setError(expenseError(e,ar)));},[ar]);
 const ready=!!(expense.receipt_object_path&&categories.some(c=>c.id===category)&&accounts.some(a=>a.id===account)&&method&&description.trim()&&note.trim()&&checked);
 const post=async()=>{if(!ready||busy)return;setBusy(true);setError('');
  try{
   const {error:e}=await supabase.rpc('erp_review_legacy_expense',{p_id:expense.id,p_category_id:category,p_account_id:account,p_method:method,p_description:description,p_reference:reference,p_review_note:note,p_confirm:checked});
   if(e)throw e;setConfirm(false);await onPosted();
  }catch(e){setError(expenseError(e,ar));setConfirm(false);}finally{setBusy(false);}
 };
 return <section className="bg-white rounded-xl border border-erp-border p-4 space-y-4">
  <h2 className="font-semibold">{ar?'مراجعة وترحيل مصروف سابق':'Review & post historical expense'}</h2>
  <p className="text-sm text-erp-muted">{ar?'المبلغ والتاريخ وسعر الصرف التاريخي ثابتة. راجع المستند وسجل المدفوعات قبل الترحيل. مشتريات البضاعة تسجل في المشتريات.':'Historical amount, date and exchange rate remain fixed. Reconcile evidence and payments before posting. Inventory purchases belong in procurement.'}</p>
  {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
   <FormField as="select" label={ar?'فئة المصروف':'Expense category'} value={category} onChange={e=>{setCategory(e.target.value);setAccount(categories.find(c=>c.id===e.target.value)?.account_id??'');}}>
    <option value="">{ar?'اختر':'Select'}</option>{categories.map(c=><option key={c.id} value={c.id}>{ar?c.name_ar||c.name:c.name}</option>)}
   </FormField>
   <FormField as="select" label={ar?'الحساب المدين':'Expense account'} value={account} onChange={e=>setAccount(e.target.value)}>
    <option value="">{ar?'اختر':'Select'}</option>{accounts.map(a=><option value={a.id} key={a.id}>{a.code} — {ar?a.name_ar||a.name:a.name}</option>)}
   </FormField>
   <FormField as="select" label={ar?'طريقة الدفع الفعلية':'Actual payment method'} value={method} onChange={e=>setMethod(e.target.value as typeof method)}>
    <option value="">{ar?'اختر':'Select'}</option><option value="cash">{ar?'نقدي':'Cash'}</option><option value="bank_transfer">{ar?'تحويل بنكي':'Bank transfer'}</option>
   </FormField>
   <FormField label={ar?'مرجع الدفع':'Payment reference'} value={reference} onChange={e=>setReference(e.target.value)}/>
   <div className="sm:col-span-2"><FormField as="textarea" label={ar?'الوصف':'Description'} value={description} onChange={e=>setDescription(e.target.value)}/></div>
   <div className="sm:col-span-2"><FormField as="textarea" label={ar?'ملاحظات التسوية المحاسبية':'Reconciliation notes'} value={note} onChange={e=>setNote(e.target.value)}/></div>
  </div>
  {!expense.receipt_object_path&&<p className="text-amber-800 text-sm">{ar?'ارفع مستند المصروف أولًا.':'Attach the supporting receipt first.'}</p>}
  <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>{ar?'راجعت مستند الدفع والحسابات وأؤكد أن هذا المبلغ مدفوع ولم يُحتسب سابقًا في قيد آخر.':'I verified payment evidence and ledger; this amount was paid and has not been recorded elsewhere.'}</label>
  <button disabled={!ready||busy} onClick={()=>setConfirm(true)} className="bg-erp-primary text-white px-4 py-2 rounded-lg disabled:opacity-50">{ar?'ترحيل للحسابات':'Post to ledger'}</button>
  <ConfirmDialog open={confirm} title={ar?'تأكيد الترحيل':'Confirm posting'} message={ar?'سيتم ترحيل '+fmtQAR(expense.amount_qar)+' في تاريخ المصروف الأصلي. لا يمكن تعديل القيد بعد الترحيل.':'Post '+fmtQAR(expense.amount_qar)+' on the original expense date. The posted journal is immutable.'} onClose={()=>setConfirm(false)} onConfirm={post} loading={busy}/>
 </section>;
}
