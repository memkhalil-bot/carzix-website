import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, Calendar, CheckCircle, AlertCircle, Paperclip } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { StatCard } from '../../components/ui/StatCard';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchExpense, approveExpense, expenseReceiptLink, expenseError, uploadExpenseReceipt } from '../../api/finance';
import { supabase } from '../../lib/supabase';
import { LegacyExpenseReview } from './LegacyExpenseReview';
import { fmtQAR } from '../../lib/format';

export default function ExpenseDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [expense, setExpense] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [receiptLink, setReceiptLink] = useState('');
  const [uploading,setUploading]=useState(false);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchExpense(id)
      .then(setExpense)
      .catch(e => setError(expenseError(e,ar)))
      .finally(() => setLoading(false));
  }, [id]);

  const handleApprove = async () => {
    if (!expense) return;
    setApproving(true); setError('');
    try {
      await approveExpense(expense.id);
      const updated = await fetchExpense(expense.id);
      setExpense(updated);
      setShowApproveConfirm(false);
    } catch (e: any) {
      setError(expenseError(e,ar)); setShowApproveConfirm(false);
    } finally {
      setApproving(false);
    }
  };

  if (loading) return (
    <Shell title={ar ? 'تفاصيل المصروف' : 'Expense'}>
      <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" /></div>
    </Shell>
  );
  if (!expense) return (
    <Shell title={ar ? 'تفاصيل المصروف' : 'Expense'}>
      <div className="p-6 text-red-600 text-sm">{error || (ar ? 'لم يتم العثور على السجل' : 'Record not found')}</div>
    </Shell>
  );

  const category = expense.expense_categories;

  return (
    <Shell title={expense.expense_number}>
      <div className="p-6 space-y-6 max-w-3xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/finance/expenses')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <ArrowLeft size={18} className={ar ? 'rotate-180' : ''} />
            </button>
            <div>
              <h1 className="text-xl font-bold text-erp-text">{expense.expense_number}</h1>
              <div className="flex items-center gap-2 mt-1">
                <StatusPill status={expense.status} lang={lang} />
                <span className="text-xs text-erp-muted">{category?.name ?? ''}</span>
              </div>
            </div>
          </div>
          {expense.status === 'pending' && expense.paid_workflow && hasPermission('finance', 'approve') && (
            <button onClick={() => setShowApproveConfirm(true)} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors">
              <CheckCircle size={15} />
              {ar ? 'اعتماد وترحيل' : 'Approve & post'}
            </button>
          )}
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {!expense.paid_workflow && !expense.journal_entry_id && <p className="bg-amber-50 p-3 rounded text-sm text-amber-900">{ar ? 'سجل تاريخي غير مرحّل؛ يحتاج مراجعة محاسبية لمنع التكرار.' : 'Historical unposted record; reconcile before posting to avoid duplicates.'}</p>}
        {!expense.journal_entry_id && !expense.receipt_object_path && hasPermission('finance','edit') && <div className="bg-white border border-erp-border rounded-lg p-4">
          <label className="inline-flex gap-2 items-center cursor-pointer text-sm text-erp-primary"><Paperclip size={16}/>{uploading?(ar?'جارٍ رفع المرفق':'Uploading'):(ar?'إرفاق فاتورة أو إيصال':'Attach invoice or receipt')}
            <input disabled={uploading} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={async e=>{
              const file=e.target.files?.[0];if(!file)return;
              setUploading(true);setError('');
              try{const path=await uploadExpenseReceipt(file);const {error}=await supabase.rpc('erp_attach_unposted_expense_receipt',{p_id:expense.id,p_path:path});if(error)throw error;setExpense(await fetchExpense(expense.id));}
              catch(err){setError(expenseError(err,ar));}finally{setUploading(false);}
            }}/>
          </label>
        </div>}
        {!expense.paid_workflow && !expense.journal_entry_id && ['pending','approved'].includes(expense.status) && hasPermission('finance','approve') && <LegacyExpenseReview expense={expense} ar={ar} onPosted={async()=>setExpense(await fetchExpense(expense.id))}/>}
        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <StatCard title={ar ? 'المبلغ (ر.ق)' : 'Amount (QAR)'} value={fmtQAR(expense.amount_qar)} icon={DollarSign} />
          <StatCard title={ar ? 'المبلغ الأصلي' : 'Original Amount'} value={expense.currency !== 'QAR' ? `${expense.currency} ${Number(expense.amount).toFixed(2)}` : fmtQAR(expense.amount)} icon={DollarSign} />
          <StatCard title={ar ? 'التاريخ' : 'Date'} value={expense.expense_date} icon={Calendar} />
          <StatCard title={ar ? 'الحالة' : 'Status'} value={expense.status} icon={expense.status === 'approved' ? CheckCircle : AlertCircle} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل المصروف' : 'Expense Details'}</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 break-words [&>div]:min-w-0">
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'رقم المصروف' : 'Expense #'}</dt><dd className="text-sm font-medium">{expense.expense_number}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الفئة' : 'Category'}</dt><dd className="text-sm font-medium">{ar ? (category?.name_ar ?? category?.name) : (category?.name ?? '—')}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'التاريخ' : 'Date'}</dt><dd className="text-sm font-medium">{expense.expense_date}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المبلغ' : 'Amount'}</dt><dd className="text-sm font-medium">{expense.currency} {Number(expense.amount).toFixed(2)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المبلغ (ر.ق)' : 'Amount (QAR)'}</dt><dd className="text-sm font-medium">{fmtQAR(expense.amount_qar)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'سعر الصرف' : 'Exchange Rate'}</dt><dd className="text-sm font-medium">{expense.exchange_rate}</dd></div>
            {expense.reference && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المرجع' : 'Reference'}</dt><dd className="text-sm font-medium">{expense.reference}</dd></div>}
            <div className="col-span-2"><dt className="text-xs text-erp-muted mb-1">{ar ? 'الوصف' : 'Description'}</dt><dd className="text-sm">{expense.description}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar?'مركز التكلفة':'Cost center'}</dt><dd>{ar?expense.cost_centers?.name_ar||expense.cost_centers?.name||'—':expense.cost_centers?.name||'—'}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'طريقة الدفع' : 'Payment method'}</dt><dd>{expense.method === 'cash' ? (ar ? 'نقدي' : 'Cash') : expense.method === 'bank_transfer' ? (ar ? 'تحويل بنكي' : 'Bank transfer') : expense.method}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الترحيل المحاسبي' : 'Ledger posting'}</dt><dd>{expense.journal_entry_id ? (ar ? 'مرحّل' : 'Posted') : (ar ? 'غير مرحّل' : 'Not posted')}</dd></div>
            {expense.receipt_object_path && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المرفق الخاص' : 'Private receipt'}</dt>
              <button className="text-erp-primary hover:underline" onClick={async () => { try { setReceiptLink(await expenseReceiptLink(expense.receipt_object_path)); } catch(e) { setError(expenseError(e,ar)); } }}>{ar ? 'إنشاء رابط مؤقت' : 'Generate temporary link'}</button>
              {receiptLink && <a href={receiptLink} target="_blank" rel="noopener noreferrer" className="block text-erp-primary underline">{ar ? 'فتح المرفق (دقيقتان)' : 'Open receipt (2 min)'}</a>}
            </div>}
            {!expense.receipt_object_path && /^https:\/\//i.test(expense.receipt_url || '') && (
              <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الإيصال' : 'Receipt'}</dt>
                <dd className="text-sm"><a href={expense.receipt_url} target="_blank" rel="noopener noreferrer" className="text-erp-primary hover:underline">{ar ? 'عرض' : 'View'}</a></dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <ConfirmDialog
        open={showApproveConfirm}
        title={ar ? 'اعتماد المصروف' : 'Approve Expense'}
        message={ar ? `هل تريد اعتماد المصروف بمبلغ ${fmtQAR(expense.amount_qar)}؟` : `Approve expense of ${fmtQAR(expense.amount_qar)}?`}
        onConfirm={handleApprove}
        onClose={() => setShowApproveConfirm(false)}
        loading={approving}
      />
    </Shell>
  );
}
