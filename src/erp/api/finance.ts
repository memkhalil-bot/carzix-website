import { supabase } from '../lib/supabase';
import type { Expense, CreditNote, JournalEntry, ChartAccount, CreditNoteReasonCode } from './types';

const EXPENSE_LINKS = '*, expense_categories(id,name,name_ar), chart_of_accounts!expenses_account_id_fkey(id,code,name,name_ar), cost_centers!expenses_cost_center_id_fkey(id,name,name_ar), suppliers!expenses_supplier_id_fkey(id,name,name_ar)';
const RECEIPT_BUCKET = 'erp-expense-receipts';
const RECEIPT_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export async function fetchExpenseCategories() {
  const { data, error } = await supabase.from('expense_categories').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchExpense(id: string): Promise<Expense> {
  const { data, error } = await supabase.from('expenses').select(EXPENSE_LINKS).eq('id', id).single();
  if (error) throw error;
  return data as unknown as Expense;
}

export async function fetchExpenses(): Promise<Expense[]> {
  const { data, error } = await supabase.from('expenses').select(EXPENSE_LINKS).order('expense_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Expense[];
}

export function validateExpenseReceipt(file: File) {
  if (!RECEIPT_TYPES[file.type] || file.size <= 0 || file.size > 10 * 1024 * 1024) throw new Error('EXPENSE_RECEIPT_FILE_INVALID');
}

export async function uploadExpenseReceipt(file: File): Promise<string> {
  validateExpenseReceipt(file);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('EXPENSE_CREATE_FORBIDDEN');
  const path = `${user.id}/${crypto.randomUUID()}.${RECEIPT_TYPES[file.type]}`;
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function expenseReceiptLink(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path, 120);
  if (error) throw error;
  return data.signedUrl;
}

export async function createExpense(fields: {
  request_id: string; category_id: string; amount: number; expense_date: string;
  currency: 'QAR' | 'USD'; method: 'cash' | 'bank_transfer';
  description: string; receipt_object_path?: string; reference?: string;
  account_id: string; cost_center_id?: string; supplier_id?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_paid_erp_expense', {
    p_request_id: fields.request_id, p_category_id: fields.category_id,
    p_amount: fields.amount, p_currency: fields.currency, p_method: fields.method,
    p_expense_date: fields.expense_date, p_description: fields.description,
    p_account_id: fields.account_id, p_cost_center_id: fields.cost_center_id ?? null,
    p_supplier_id: fields.supplier_id ?? null, p_reference: fields.reference ?? null,
    p_receipt_object_path: fields.receipt_object_path ?? null,
  });
  if (error) throw error;
  return data as string;
}

export async function editUnpostedExpense(id: string, fields: {
  category_id: string; account_id: string; cost_center_id?: string; supplier_id?: string; amount: number;
  method: 'cash' | 'bank_transfer'; expense_date: string; description: string; reference?: string; receipt_object_path?: string;
}): Promise<void> {
  const {error}=await supabase.rpc('erp_edit_unposted_expense',{
    p_id:id,p_category_id:fields.category_id,p_account_id:fields.account_id,p_cost_center_id:fields.cost_center_id??null,
    p_supplier_id:fields.supplier_id??null,p_amount:fields.amount,p_method:fields.method,p_expense_date:fields.expense_date,
    p_description:fields.description,p_reference:fields.reference??null,p_receipt_path:fields.receipt_object_path??null
  });
  if(error)throw error;
}
export async function deleteUnpostedExpense(id:string):Promise<void>{
  const {error}=await supabase.rpc('erp_delete_unposted_expense',{p_id:id});
  if(error)throw error;
}
export function isUnpostedExpenseEditable(e:Expense):boolean{
 return !e.journal_entry_id && (e.paid_workflow?e.status==='pending':['pending','approved'].includes(e.status));
}

export async function approveExpense(id: string): Promise<void> {
  const { error } = await supabase.rpc('approve_paid_erp_expense', { p_id: id });
  if (error) throw error;
}

export function expenseError(error: unknown, ar: boolean): string {
  const msg = typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error);
  const codes: Record<string, [string,string]> = {
    EXPENSE_NOT_EDITABLE: ['المصروف مرحّل أو مرتبط بقيد؛ لا يمكن تعديله أو حذفه.', 'Expense is posted or linked to a journal; editing and deletion are blocked.'],
    EXPENSE_EDIT_FORBIDDEN: ['ليس لديك صلاحية تعديل المصروف.', 'You do not have permission to edit expenses.'],
    EXPENSE_DELETE_FORBIDDEN: ['ليس لديك صلاحية حذف المصروف.', 'You do not have permission to delete expenses.'],
    EXPENSE_COST_CENTER_INVALID: ['اختر مركز تكلفة نشطًا.', 'Select an active cost center.'],
    EXPENSE_ALREADY_LINKED: ['المصروف مرتبط بقيد أو تمت مراجعته؛ لا يمكن ترحيله مجددًا.', 'Expense already linked or reviewed; posting again is blocked.'],
    EXPENSE_REVIEW_EVIDENCE_REQUIRED: ['أرفق المستند وأكّد مراجعة الدفع وعدم التكرار مع كتابة ملاحظات التسوية.', 'Attach evidence and confirm payment and duplicate review with reconciliation notes.'],
    EXPENSE_CREATE_FORBIDDEN: ['ليس لديك صلاحية تسجيل المصروف.', 'You do not have permission to create an expense.'],
    EXPENSE_APPROVE_FORBIDDEN: ['ليس لديك صلاحية اعتماد المصروف.', 'You do not have permission to approve an expense.'],
    EXPENSE_INVALID: ['تحقق من المبلغ والتاريخ والوصف وطريقة الدفع.', 'Check the amount, date, description and payment method.'],
    EXPENSE_USE_PROCUREMENT: ['سجّل شراء البضاعة في المشتريات وليس المصروفات التشغيلية.', 'Record inventory purchases in Procurement, not operating expenses.'],
    EXPENSE_ACCOUNT_REQUIRED: ['اختر حساب مصروفات تشغيلية صالحًا.', 'Select a valid operating expense account.'],
    EXPENSE_RATE_REQUIRED: ['اضبط سعر الدولار في إعدادات الشركة أولًا.', 'Set the USD rate in Company Settings first.'],
    EXPENSE_RECONCILIATION_REQUIRED: ['هذا سجل سابق يحتاج مراجعة محاسبية قبل الترحيل.', 'This historical record needs accounting reconciliation before posting.'],
    EXPENSE_REQUEST_CONFLICT: ['تم تسجيل طلب مختلف بنفس المعرف. حدّث القائمة قبل إعادة المحاولة.', 'This request ID already belongs to a different expense. Refresh before retrying.'],
    EXPENSE_RECEIPT_FILE_INVALID: ['اختر PDF أو JPG أو PNG أو WebP بحجم لا يتجاوز 10 ميغابايت.', 'Choose PDF, JPG, PNG or WebP up to 10 MB.'],
  };
  const key = Object.keys(codes).find(k => msg.includes(k));
  return key ? codes[key][ar ? 0 : 1] : (ar ? 'تعذر إتمام العملية. تحقق من الاتصال والصلاحيات ثم أعد المحاولة.' : 'Unable to complete the operation. Check connection and permissions, then retry.');
}

export async function fetchCreditNotes(): Promise<CreditNote[]> {
  const { data, error } = await supabase
    .from('credit_notes')
    .select('*, customers(id,name,name_ar,customer_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchCreditNote(id: string): Promise<CreditNote> {
  const { data, error } = await supabase
    .from('credit_notes')
    .select('*, customers(id,name,name_ar,customer_number)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function createCreditNote(fields: {
  customer_id: string; customer_name: string;
  invoice_id?: string; reason_code: CreditNoteReasonCode;
  reason_detail?: string; total_amount: number;
  issue_date?: string;
}): Promise<CreditNote> {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'CN' });
  const { data: cn, error } = await supabase
    .from('credit_notes')
    .insert({
      cn_number: num, customer_id: fields.customer_id,
      customer_name: fields.customer_name,
      invoice_id: fields.invoice_id ?? null,
      reason_code: fields.reason_code,
      reason_detail: fields.reason_detail ?? null,
      total_amount: fields.total_amount,
      issue_date: fields.issue_date ?? new Date().toISOString().slice(0, 10),
      status: 'confirmed',
    })
    .select()
    .single();
  if (error) throw error;
  return cn;
}

export async function applyCreditNote(params: { credit_note_id: string; invoice_id: string; amount: number }): Promise<void> {
  const { error } = await supabase.rpc('apply_credit_note', {
    p_cn_id: params.credit_note_id, p_invoice_id: params.invoice_id, p_amount: params.amount,
  });
  if (error) throw error;
}

export async function fetchJournalEntries(): Promise<JournalEntry[]> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('*, employees(full_name), journal_entry_lines(id,account_id,entry_id,debit_amount,credit_amount,description,chart_of_accounts(code,name,name_ar))')
    .order('entry_date', { ascending: false })
    .limit(100);
  if (error) throw error;
  return ((data ?? []) as any).map((e: any) => ({
    ...e,
    journal_lines: e.journal_entry_lines,
  }));
}

export async function fetchChartOfAccounts(): Promise<ChartAccount[]> {
  const { data, error } = await supabase
    .from('chart_of_accounts')
    .select('id, code, name, name_ar, account_type, parent_id, is_control, is_active')
    .order('code');
  if (error) throw error;
  return (data ?? []) as any;
}
