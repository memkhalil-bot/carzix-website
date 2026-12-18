import { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, Percent, Receipt } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { fmtQAR } from '../../lib/format';

type Rate = { variant_id: string; sku: string; rate_pct: number };
type Collection = { invoice_id: string; invoice_number: string; customer_name: string; rep_name: string; total_amount: number; method: string; payment_reference: string | null; paid: boolean; created_at: string; verified_at: string | null; returned?: boolean; refund_reference?: string | null };
type Management = { can_set_rates: boolean; reps: { id: string; name: string }[]; rates: Rate[]; count: number; collections: Collection[] };
type Product = { id: string; sku: string };
const inputClass = 'w-full rounded-lg border border-erp-border bg-white text-gray-900 px-3 py-2 text-sm';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 text-sm font-medium disabled:opacity-50';

export function CommissionPolicies() {
  const { lang } = useLang();
  const { employee } = useAuth();
  const ar = lang === 'ar';
  const tr = (a: string, e: string) => ar ? a : e;
  const manager = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;
  const [snapshot, setSnapshot] = useState<Management | null>(null);
  const [rep, setRep] = useState('');
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState(true);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState('');
  const [variant, setVariant] = useState('');
  const [rate, setRate] = useState('');
  const [collection, setCollection] = useState<Collection | null>(null);
  const [reference, setReference] = useState('');
  const [checked, setChecked] = useState(false);
  const [returning,setReturning] = useState<Collection|null>(null);
  const [returnReason,setReturnReason] = useState('');
  const [refundRef,setRefundRef] = useState('');
  const [returnChecked,setReturnChecked] = useState(false);

  useEffect(() => {
    if (!manager) { setLoading(false); return; }
    let current = true;
    setLoading(true); setSnapshot(null); setError('');
    supabase.rpc('erp_field_management', { p_employee_id: rep || null, p_offset: page * 50, p_pending_only: pending })
      .then(({data, error: err}) => {
        if (!current) return;
        if (err) setError(err.message);
        else setSnapshot(data as Management);
        setLoading(false);
      });
    return () => { current = false; };
  }, [manager, rep, page, pending, revision]);

  useEffect(() => {
    if (!manager) return;
    let current = true;
    const timer = setTimeout(() => {
      let request = supabase.from('product_variants').select('id,sku').eq('is_active', true).order('sku').limit(100);
      if (query.trim()) request = request.ilike('sku', '%' + query.trim().replace(/[%_]/g, '') + '%');
      request.then(({ data, error: err }) => { if (current && !err) setProducts(data ?? []); });
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [manager, query]);

  const oldRate = snapshot?.rates.find(r => r.variant_id === variant);
  const saveRate = async () => {
    if (!snapshot?.can_set_rates || loading || busy || !rep || !variant || !rate.trim()) return;
    const num = Number(rate);
    if (!Number.isFinite(num) || num < 0 || num > 100 || !/^\d+(\.\d{1,2})?$/.test(rate)) {
      setError(tr('أدخل نسبة من 0 إلى 100 بمنزلتين عشريتين بحد أقصى.', 'Enter 0–100 with up to two decimal places.')); return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const {error: err} = await supabase.rpc('set_rep_product_commission', { p_employee_id: rep, p_variant_id: variant, p_rate: num, p_expected_rate: oldRate?.rate_pct ?? null });
      if (err) throw err;
      setNotice(tr('تم اعتماد النسبة للعمليات الجديدة فقط.', 'Approved for future invoices only.'));
      setRevision(n => n + 1);
    } catch (e: any) { setError(e.message ?? String(e)); } finally { setBusy(false); }
  };

  const verify = async () => {
    if (!collection || !checked || !reference.trim() || busy || !snapshot) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const {error: err} = await supabase.rpc('verify_field_collection', { p_invoice_id: collection.invoice_id, p_reference: reference.trim() });
      if (err) throw err;
      setCollection(null); setReference(''); setChecked(false); setPage(0);
      setNotice(tr('تم اعتماد التحصيل والقيد المحاسبي.', 'Collection and accounting entry verified.'));
      setRevision(n => n + 1);
    } catch (e: any) { setError(e.message ?? String(e)); } finally { setBusy(false); }
  };

  const postReturn = async () => {
    if (!returning || !returnChecked || !returnReason.trim() || (returning.paid && !refundRef.trim()) || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const {error:err} = await supabase.rpc('return_field_invoice',{p_invoice_id:returning.invoice_id,p_reason:returnReason.trim(),p_refund_reference:returning.paid?refundRef.trim():null});
      if(err) throw err;
      setReturning(null);setCollection(null);setNotice(tr('تم تسجيل المرتجع وعكس القيد والعمولة.','Full return and reversal recorded.'));setPage(0);setRevision(n=>n+1);
    } catch(e:any){setError(e.message??String(e));} finally{setBusy(false);}
  };

  const pickVariant = (id: string) => {
    setVariant(id); const found = snapshot?.rates.find(r => r.variant_id === id);
    setRate(found ? String(found.rate_pct) : '');
  };

  return <Shell title={tr('عمولات وتحصيلات المناديب', 'Field commissions & collections')}>
    <div className="space-y-5 max-w-7xl mx-auto">
      {!manager ? <p role="alert" className="p-4 rounded-lg bg-amber-50 text-amber-900">{tr('هذه الشاشة للإدارة فقط.', 'Management access only.')}</p> : <>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-semibold text-xl text-erp-text">{tr('عمولات وتحصيلات المناديب', 'Field commissions & collections')}</h2>
            <p className="text-sm text-erp-muted">{tr('اعتماد أسعار العمولات ومطابقة إيصالات التحصيل مع الفواتير.', 'Approve commission rates and reconcile receipts with invoices.')}</p>
          </div>
          <button className={buttonClass} disabled={loading || busy} onClick={() => setRevision(n => n + 1)}><RefreshCw size={16}/>{tr('تحديث', 'Refresh')}</button>
        </div>
        {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-sm">{tr('تعذر إتمام العملية: ', 'Operation unavailable: ')}{error}</p>}
        {notice && <p role="status" className="bg-green-50 text-green-800 rounded-lg p-3 text-sm">{notice}</p>}
        {!snapshot && !loading && <div className="bg-amber-50 text-amber-900 rounded-lg p-4 text-sm">{tr('الربط المحاسبي الجديد غير مثبت أو غير متاح بعد. لا يمكن اعتماد تحصيل أو عمولة من هذه الشاشة الآن.', 'The new accounting integration is not installed or accessible. Verification and rate changes are unavailable.')}</div>}
        {loading && <p role="status" className="text-erp-muted">{tr('جاري التحميل…', 'Loading…')}</p>}
        <div className="max-w-sm">
          <label className="block text-sm font-medium mb-1 text-erp-text">{tr('المندوب (تصفية)', 'Representative (filter)')}</label>
          <select className={inputClass} value={rep} disabled={busy || loading} onChange={e => { setRep(e.target.value); setPage(0); setVariant(''); setRate(''); setCollection(null); }}>
            <option value="">{tr('جميع المناديب', 'All representatives')}</option>
            {(snapshot?.reps ?? []).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
        <section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4 space-y-4">
          <h3 className="flex items-center gap-2 font-semibold"><Percent size={18}/>{tr('نسبة العمولة حسب المنتج والمندوب', 'Commission by product and representative')}</h3>
          <p className="text-sm text-gray-600">{tr('النسبة تحتسب على قيمة البيع المعتمدة. 0% تعني عدم وجود عمولة. تغيير النسبة لا يغير عمولات الفواتير السابقة.', 'Rate is based on approved sales value. 0% means no commission. Changes never alter past invoices.')}</p>
          {rep && snapshot ? <>
            <div className="grid gap-3 md:grid-cols-3">
              <div><label className="block text-sm mb-1">{tr('بحث بكود الصنف', 'Search SKU')}</label><input className={inputClass} value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('أدخل SKU', 'Enter SKU')}/></div>
              <div><label className="block text-sm mb-1">{tr('الصنف', 'Product variant')}</label><select className={inputClass} value={variant} onChange={e => pickVariant(e.target.value)} disabled={busy || !snapshot.can_set_rates}><option value="">{tr('اختر الصنف', 'Select variant')}</option>{products.map(p => <option key={p.id} value={p.id}>{p.sku}</option>)}</select></div>
              <div><label className="block text-sm mb-1">{tr('النسبة %', 'Rate %')}</label><input className={inputClass} type="number" min="0" max="100" step="0.01" value={rate} onChange={e => setRate(e.target.value)} disabled={busy || !snapshot.can_set_rates}/></div>
            </div>
            <button className={buttonClass} onClick={saveRate} disabled={busy || loading || !snapshot.can_set_rates || !variant || !rate.trim()}>{tr('اعتماد النسبة', 'Approve rate')}</button>
            <div className="overflow-x-auto"><table className="w-full text-sm text-start"><thead className="bg-gray-50"><tr><th className="text-start p-3">{tr('كود الصنف', 'SKU')}</th><th className="text-end p-3">{tr('النسبة', 'Rate')}</th></tr></thead><tbody>{snapshot.rates.map(r => <tr key={r.variant_id} className="border-b border-gray-200"><td className="p-3">{r.sku}</td><td className="p-3 text-end tabular-nums">{Number(r.rate_pct).toFixed(2)}%</td></tr>)}</tbody></table>{snapshot.rates.length===0 && <p className="p-3 text-gray-600 text-sm">{tr('لا توجد نسب معتمدة لهذا المندوب.', 'No approved rates for this representative.')}</p>}</div>
          </> : <p className="text-sm text-gray-600">{tr('اختر مندوبًا لعرض نسبه.', 'Select a representative to view rates.')}</p>}
        </section>
        <section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4 space-y-4">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h3 className="flex items-center gap-2 font-semibold"><Receipt size={18}/>{tr('التحصيلات', 'Collections')}</h3>
            <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={pending} disabled={busy || loading} onChange={e => {setPending(e.target.checked);setPage(0);setCollection(null);}}/>{tr('بانتظار التحقق فقط', 'Pending verification only')}</label>
          </div>
          {snapshot && <><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-gray-50"><tr>{[tr('الفاتورة','Invoice'),tr('العميل','Customer'),tr('المندوب','Rep'),tr('القيمة','Amount'),tr('طريقة الدفع','Method'),tr('المرجع','Reference'),tr('الحالة','Status')].map(h => <th key={h} className="text-start p-3 whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{snapshot.collections.map(c => <tr className="border-b border-gray-200" key={c.invoice_id}><td className="p-3 break-all min-w-32">{c.invoice_number}</td><td className="p-3">{c.customer_name}</td><td className="p-3">{c.rep_name}</td><td className="p-3 whitespace-nowrap tabular-nums">{fmtQAR(Number(c.total_amount))}</td><td className="p-3">{c.method==='cash'?tr('نقدي','Cash'):c.method==='pos'?tr('بطاقة','Card'):tr('تحويل','Transfer')}</td><td className="p-3">{c.payment_reference || '—'}</td><td className="p-3">{c.returned?<span className="text-gray-600">{tr('مرتجع بالكامل','Fully returned')}</span>:<>{c.paid?<span className="text-green-700">{tr('معتمد','Verified')}</span>:<button className="text-erp-primary font-medium underline" disabled={busy} onClick={()=>{setReturning(null);setCollection(c);setReference('');setChecked(false);}}>{tr('مراجعة','Review')}</button>}<button className="block text-red-700 underline mt-1" disabled={busy} onClick={()=>{setCollection(null);setReturning(c);setReturnReason('');setRefundRef('');setReturnChecked(false);}}>{tr('مرتجع كامل','Full return')}</button></>}</td></tr>)}</tbody></table></div>
          {snapshot.collections.length===0 && <p className="text-sm text-gray-600">{tr('لا توجد تحصيلات مطابقة.', 'No matching collections.')}</p>}
          <div className="flex items-center justify-between text-sm"><span>{snapshot.count} {tr('سجلًا','records')}</span><div className="flex gap-2"><button className="border rounded px-3 py-1 disabled:opacity-50" disabled={!page || busy} onClick={()=>setPage(p=>p-1)}>{tr('السابق','Previous')}</button><button className="border rounded px-3 py-1 disabled:opacity-50" disabled={(page+1)*50>=snapshot.count || busy} onClick={()=>setPage(p=>p+1)}>{tr('التالي','Next')}</button></div></div></>}
          {returning && <div className="border border-red-200 rounded-xl p-4 bg-red-50 space-y-3">
            <h4 className="font-medium">{tr('مرتجع كامل للفاتورة','Full invoice return')} — {fmtQAR(Number(returning.total_amount))}</h4>
            <p className="text-sm">{tr('هذه العملية تعيد جميع الأصناف السليمة إلى عهدة نفس المندوب وتعكس المبيعات والتكلفة والعمولة. للفاتورة المدفوعة يجب رد كامل المبلغ فعليًا قبل الاعتماد.','This returns all sellable goods to the originating representative and reverses revenue, cost and commission. For paid invoices, actually refund the full amount before approval.')}</p>
            <label className="block text-sm">{tr('سبب المرتجع','Reason')}<textarea className={inputClass} value={returnReason} onChange={e=>setReturnReason(e.target.value)}/></label>
            {returning.paid&&<label className="block text-sm">{tr('رقم إيصال رد المبلغ','Refund receipt reference')}<input className={inputClass} value={refundRef} onChange={e=>setRefundRef(e.target.value)}/></label>}
            <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={returnChecked} onChange={e=>setReturnChecked(e.target.checked)}/>{tr('تحققت من استلام كل البضاعة بحالة صالحة للبيع ورد المبلغ إن كانت مدفوعة','I inspected all returned goods and verified any required full refund')}</label>
            <div className="flex gap-2"><button className={buttonClass} disabled={busy||!returnChecked||!returnReason.trim()||(returning.paid&&!refundRef.trim())} onClick={postReturn}>{tr('اعتماد المرتجع الكامل','Approve full return')}</button><button className="border rounded-lg px-3 py-2" disabled={busy} onClick={()=>setReturning(null)}>{tr('إلغاء','Cancel')}</button></div>
          </div>}
          {collection && <div className="border border-amber-200 rounded-xl p-4 bg-amber-50 space-y-3">
            <h4 className="font-medium">{tr('مراجعة التحصيل','Verify collection')} — {fmtQAR(Number(collection.total_amount))}</h4>
            <p className="text-sm">{tr('طابق المبلغ مع إيصال POS أو كشف البنك أو إيصال النقدية قبل الاعتماد. لا يكفي إدخال المرجع وحده.', 'Match the amount with the POS receipt, bank statement or cash receipt before verification. A reference alone is not proof.')}</p>
            <label className="block text-sm">{tr('المرجع الفعلي من الإيصال','Actual receipt reference')}<input className={inputClass} value={reference} onChange={e=>setReference(e.target.value)}/></label>
            <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>{tr('راجعت الإيصال وتأكدت من المبلغ','I checked the receipt and confirmed the amount')}</label>
            <div className="flex gap-2"><button className={buttonClass} disabled={busy || !checked || !reference.trim()} onClick={verify}><CheckCircle2 size={16}/>{tr('اعتماد التحصيل','Verify collection')}</button><button className="border rounded-lg px-3 py-2" disabled={busy} onClick={()=>setCollection(null)}>{tr('إلغاء','Cancel')}</button></div>
          </div>}
        </section>
      </>}
    </div>
  </Shell>;
}
