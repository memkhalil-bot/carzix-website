import { useEffect, useState, useCallback } from 'react';
import { Plus, XCircle, Share2, CheckCircle2, AlertCircle, Loader2, Printer } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { FormField } from '../../components/ui/FormField';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fmtQAR, todayISO } from '../../lib/format';
import { printDocument } from '../../lib/print';

interface CustodyItem {
  variant_id: string;
  quantity_held: number;
  product_name: string;
  sku: string;
  unit_price: number;
}

interface LineItem {
  variant_id: string;
  quantity: number;
  unit_price: number;
  discount_pct: number;
  line_total: number;
}

interface Customer { id: string; name: string; name_ar: string | null; customer_number: string }

type Step = 'form' | 'confirm' | 'done';

export function RepMobileInvoice() {
  const { lang } = useLang();
  const { user } = useAuth();
  const ar = lang === 'ar';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [custody, setCustody] = useState<CustodyItem[]>([]);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [step, setStep] = useState<Step>('form');
  const [result, setResult] = useState<{ invoice_id: string; invoice_number: string; total: number; commission: number } | null>(null);

  const [form, setForm] = useState({
    customer_id: '',
    issue_date: todayISO(),
    notes: '',
    payment_method: 'cash' as 'cash' | 'pos' | 'bank_transfer' | 'credit',
    payment_ref: '',
  });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: empRow } = await supabase
        .from('employees')
        .select('id')
        .eq('auth_user_id', user?.id ?? '')
        .single();
      if (!empRow) return;
      setEmployeeId(empRow.id);

      const today = new Date().toISOString().slice(0, 10);

      const [custRes, custodyRes, sessRes] = await Promise.all([
        supabase.from('customers').select('id,name,name_ar,customer_number').eq('status', 'active').order('name').limit(500),
        supabase.from('rep_stock_custody')
          .select('variant_id,quantity_held,product_variants(sku_suffix,products(name,name_ar),sales_price_qar)')
          .eq('employee_id', empRow.id)
          .gt('quantity_held', 0),
        supabase.from('rep_work_sessions')
          .select('id')
          .eq('employee_id', empRow.id)
          .eq('status', 'active')
          .gte('start_time', today)
          .maybeSingle(),
      ]);

      setCustomers((custRes.data ?? []) as Customer[]);
      setCustody((custodyRes.data ?? []).map((r: any) => ({
        variant_id: r.variant_id,
        quantity_held: r.quantity_held,
        product_name: ar ? (r.product_variants?.products?.name_ar || r.product_variants?.products?.name || '') : (r.product_variants?.products?.name || ''),
        sku: r.product_variants?.sku_suffix ?? '',
        unit_price: r.product_variants?.sales_price_qar ?? 0,
      })));
      if (sessRes.data) setSessionId(sessRes.data.id);
    } finally {
      setLoading(false);
    }
  }, [ar, user?.id]);

  useEffect(() => { load(); }, [load]);

  const recalcLine = (item: LineItem): LineItem => {
    const total = item.quantity * item.unit_price * (1 - item.discount_pct / 100);
    return { ...item, line_total: Math.max(0, parseFloat(total.toFixed(3))) };
  };

  const updateItem = (idx: number, field: keyof LineItem, val: string | number) => {
    setItems(prev => {
      const updated = prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, [field]: field === 'variant_id' ? val : (parseFloat(String(val)) || 0) };
        // Auto-fill price from custody when product selected
        if (field === 'variant_id') {
          const c = custody.find(c => c.variant_id === val);
          if (c) next.unit_price = c.unit_price;
        }
        return recalcLine(next);
      });
      return updated;
    });
  };

  const addItem = () => setItems(p => [...p, { variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
  const removeItem = (idx: number) => setItems(p => p.filter((_, i) => i !== idx));

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const vatRate = 0.05;
  const vatAmount = parseFloat((subtotal * vatRate).toFixed(3));
  const total = parseFloat((subtotal + vatAmount).toFixed(3));

  const selectedCustomer = customers.find(c => c.id === form.customer_id);

  const handleSubmit = async () => {
    if (!form.customer_id) { setMsg(ar ? 'اختر العميل' : 'Select a customer'); return; }
    if (items.some(i => !i.variant_id || i.quantity <= 0)) { setMsg(ar ? 'أضف منتجاً صحيحاً' : 'Add at least one valid item'); return; }
    if (!employeeId) { setMsg(ar ? 'خطأ في بيانات المندوب' : 'Employee not found'); return; }

    // Validate stock
    for (const item of items) {
      const c = custody.find(c => c.variant_id === item.variant_id);
      if (!c || c.quantity_held < item.quantity) {
        const name = c?.product_name ?? item.variant_id;
        setMsg(ar ? `مخزون غير كافٍ: ${name}` : `Insufficient stock: ${name}`);
        return;
      }
    }

    setSaving(true);
    setMsg('');
    try {
      // 1. Build invoice number
      const { data: invNum, error: numErr } = await supabase.rpc('next_doc_number', { p_prefix: 'INV' });
      if (numErr) throw numErr;

      // 2. Create the invoice
      const customerName = ar
        ? (selectedCustomer?.name_ar || selectedCustomer?.name || '')
        : (selectedCustomer?.name || '');

      const { data: inv, error: ie } = await supabase
        .from('sales_invoices')
        .insert({
          invoice_number: invNum,
          customer_id: form.customer_id,
          customer_name: customerName,
          issue_date: form.issue_date,
          due_date: form.issue_date,
          status: 'draft',
          subtotal,
          tax_qar: vatAmount,
          total_amount: total,
          balance_due: total,
          notes: form.notes || null,
          rep_session_id: sessionId,
        })
        .select('id,invoice_number')
        .single();
      if (ie) throw ie;

      // 3. Insert invoice items
      const { error: liErr } = await supabase.from('sales_invoice_items').insert(
        items.map(item => ({
          invoice_id: inv.id,
          variant_id: item.variant_id,
          quantity: item.quantity,
          unit_price: item.unit_price,
          discount_pct: item.discount_pct,
          line_total: item.line_total,
        }))
      );
      if (liErr) throw liErr;

      // 4. Post the field invoice (deducts custody, confirms, calculates commission)
      const { data: postResult, error: postErr } = await supabase.rpc('post_field_invoice', {
        p_invoice_id: inv.id,
        p_employee_id: employeeId,
        p_session_id: sessionId ?? null,
        p_visit_id: null,
      });
      if (postErr) throw postErr;

      // 5. Record payment if not credit
      if (form.payment_method !== 'credit') {
        await supabase.from('sales_payments').insert({
          invoice_id: inv.id,
          payment_date: form.issue_date,
          amount: total,
          method: form.payment_method,
          bank_reference: form.payment_ref || null,
          status: 'confirmed',
        });
        // Update balance_due
        await supabase.from('sales_invoices')
          .update({ balance_due: 0 })
          .eq('id', inv.id);
      }

      setResult({
        invoice_id: inv.id,
        invoice_number: inv.invoice_number,
        total,
        commission: postResult?.commission ?? 0,
      });
      setStep('done');
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    if (!result) return;
    const customerName = ar
      ? (selectedCustomer?.name_ar || selectedCustomer?.name || '')
      : (selectedCustomer?.name || '');
    const text = ar
      ? `فاتورة رقم: ${result.invoice_number}\nالعميل: ${customerName}\nالإجمالي: ${fmtQAR(result.total)}\nالتاريخ: ${form.issue_date}`
      : `Invoice: ${result.invoice_number}\nCustomer: ${customerName}\nTotal: ${fmtQAR(result.total)}\nDate: ${form.issue_date}`;

    if (navigator.share) {
      try { await navigator.share({ text, title: ar ? 'فاتورة CARZIX' : 'CARZIX Invoice' }); return; } catch {}
    }
    // WhatsApp fallback
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handlePrint = () => {
    if (!result) return;
    const customerName = ar
      ? (selectedCustomer?.name_ar || selectedCustomer?.name || '')
      : (selectedCustomer?.name || '');
    const rows = items.map(i => {
      const c = custody.find(c => c.variant_id === i.variant_id);
      const name = c?.product_name ?? '';
      return `<tr><td>${name}</td><td style="text-align:right">${i.quantity}</td><td style="text-align:right">${fmtQAR(i.unit_price)}</td><td style="text-align:right">${i.discount_pct}%</td><td style="text-align:right">${fmtQAR(i.line_total)}</td></tr>`;
    }).join('');
    const html = `
      <style>body{font-family:sans-serif;font-size:12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:4px 8px}th{background:#f5f5f5}h2{margin:0 0 4px}</style>
      <h2>${ar ? 'فاتورة' : 'Invoice'}: ${result.invoice_number}</h2>
      <p>${ar ? 'العميل' : 'Customer'}: ${customerName} | ${ar ? 'التاريخ' : 'Date'}: ${form.issue_date}</p>
      <table>
        <thead><tr><th>${ar ? 'المنتج' : 'Product'}</th><th>${ar ? 'الكمية' : 'Qty'}</th><th>${ar ? 'السعر' : 'Price'}</th><th>${ar ? 'الخصم' : 'Disc'}</th><th>${ar ? 'الإجمالي' : 'Total'}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="text-align:right;margin-top:8px"><strong>${ar ? 'الإجمالي شامل الضريبة' : 'Total incl. VAT'}: ${fmtQAR(result.total)}</strong></p>
    `;
    printDocument(html, result.invoice_number);
  };

  const resetInvoice = () => {
    setForm({ customer_id: '', issue_date: todayISO(), notes: '', payment_method: 'cash', payment_ref: '' });
    setItems([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
    setResult(null);
    setStep('form');
    setMsg('');
    load();
  };

  if (loading) {
    return (
      <Shell title={ar ? 'فاتورة ميدانية' : 'Field Invoice'}>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-erp-primary" />
        </div>
      </Shell>
    );
  }

  if (step === 'done' && result) {
    return (
      <Shell title={ar ? 'فاتورة ميدانية' : 'Field Invoice'}>
        <div className="max-w-lg mx-auto space-y-4">
          <div className="bg-green-50 border border-green-200 rounded-xl p-6 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto" />
            <h2 className="text-lg font-bold text-erp-text">
              {ar ? 'تم إصدار الفاتورة بنجاح' : 'Invoice posted successfully'}
            </h2>
            <p className="text-2xl font-bold text-erp-primary">{result.invoice_number}</p>
            <p className="text-erp-muted text-sm">{fmtQAR(result.total)}</p>
            {result.commission > 0 && (
              <p className="text-sm text-green-700 font-medium">
                {ar ? `العمولة المحسوبة: ${fmtQAR(result.commission)}` : `Calculated commission: ${fmtQAR(result.commission)}`}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleShare}
              className="flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-medium transition-colors"
            >
              <Share2 className="w-5 h-5" />
              {ar ? 'مشاركة عبر واتساب' : 'Share via WhatsApp'}
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center justify-center gap-2 border border-erp-border hover:bg-gray-50 text-erp-text py-3 rounded-xl font-medium transition-colors"
            >
              <Printer className="w-5 h-5" />
              {ar ? 'طباعة' : 'Print'}
            </button>
          </div>

          <button
            onClick={resetInvoice}
            className="w-full border border-erp-border hover:bg-gray-50 text-erp-text py-3 rounded-xl font-medium transition-colors"
          >
            {ar ? 'فاتورة جديدة' : 'New Invoice'}
          </button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title={ar ? 'فاتورة ميدانية' : 'Field Invoice'}>
      <div className="max-w-lg mx-auto space-y-4 pb-8">
        {msg && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {!sessionId && (
          <div className="bg-orange-50 border border-orange-200 text-orange-700 rounded-lg px-4 py-3 text-sm">
            {ar ? 'تنبيه: لم تبدأ جلسة عمل. يُنصح ببدء العمل أولاً.' : 'Note: No active work session. Consider starting your work day first.'}
          </div>
        )}

        {/* Customer */}
        <div className="bg-white rounded-xl border border-erp-border p-4 space-y-3">
          <h3 className="font-semibold text-erp-text">{ar ? 'بيانات العميل' : 'Customer'}</h3>
          <FormField label={ar ? 'العميل' : 'Customer'} required>
            <select
              value={form.customer_id}
              onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
            >
              <option value="">{ar ? 'اختر العميل' : 'Select customer'}</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {ar ? (c.name_ar || c.name) : c.name} ({c.customer_number})
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={ar ? 'التاريخ' : 'Date'}>
              <input
                type="date"
                value={form.issue_date}
                onChange={e => setForm(p => ({ ...p, issue_date: e.target.value }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              />
            </FormField>
            <FormField label={ar ? 'طريقة الدفع' : 'Payment'}>
              <select
                value={form.payment_method}
                onChange={e => setForm(p => ({ ...p, payment_method: e.target.value as any }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              >
                <option value="cash">{ar ? 'نقداً' : 'Cash'}</option>
                <option value="pos">{ar ? 'بطاقة (POS)' : 'Card (POS)'}</option>
                <option value="bank_transfer">{ar ? 'تحويل بنكي' : 'Bank Transfer'}</option>
                <option value="credit">{ar ? 'آجل' : 'Credit'}</option>
              </select>
            </FormField>
          </div>
          {(form.payment_method === 'pos' || form.payment_method === 'bank_transfer') && (
            <FormField label={ar ? 'رقم المرجع' : 'Reference #'}>
              <input
                type="text"
                value={form.payment_ref}
                onChange={e => setForm(p => ({ ...p, payment_ref: e.target.value }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                placeholder={ar ? 'رقم العملية' : 'Transaction ref'}
              />
            </FormField>
          )}
        </div>

        {/* Line items */}
        <div className="bg-white rounded-xl border border-erp-border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-erp-text">{ar ? 'الأصناف' : 'Items'}</h3>
            <button onClick={addItem} className="text-xs text-erp-primary hover:underline flex items-center gap-1">
              <Plus className="w-3 h-3" />
              {ar ? 'إضافة صنف' : 'Add item'}
            </button>
          </div>

          {custody.length === 0 && (
            <p className="text-sm text-orange-600">
              {ar ? 'لا يوجد مخزون في عهدتك. تواصل مع المدير لطلب نقل المخزون.' : 'No stock in your custody. Contact manager to request a stock transfer.'}
            </p>
          )}

          {items.map((item, idx) => {
            const c = custody.find(c => c.variant_id === item.variant_id);
            const availableQty = c?.quantity_held ?? 0;
            const qtyExceeded = item.variant_id && item.quantity > availableQty;
            return (
              <div key={idx} className="border border-erp-border rounded-lg p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <select
                      value={item.variant_id}
                      onChange={e => updateItem(idx, 'variant_id', e.target.value)}
                      className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                    >
                      <option value="">{ar ? 'اختر منتجاً' : 'Select product'}</option>
                      {custody.map(c => (
                        <option key={c.variant_id} value={c.variant_id}>
                          {c.product_name} ({c.sku}) — {ar ? 'متاح:' : 'avail:'} {c.quantity_held}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    onClick={() => removeItem(idx)}
                    disabled={items.length === 1}
                    className="text-red-400 hover:text-red-600 disabled:opacity-30 p-1"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-xs text-erp-muted block mb-0.5">{ar ? 'الكمية' : 'Qty'}</label>
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={e => updateItem(idx, 'quantity', e.target.value)}
                      className={`w-full border rounded-lg px-2 py-1.5 text-sm ${qtyExceeded ? 'border-red-400 bg-red-50' : 'border-erp-border'}`}
                    />
                    {qtyExceeded && <p className="text-xs text-red-500 mt-0.5">{ar ? `متاح: ${availableQty}` : `Avail: ${availableQty}`}</p>}
                  </div>
                  <div>
                    <label className="text-xs text-erp-muted block mb-0.5">{ar ? 'السعر' : 'Price'}</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.unit_price}
                      onChange={e => updateItem(idx, 'unit_price', e.target.value)}
                      className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-erp-muted block mb-0.5">{ar ? 'خصم%' : 'Disc%'}</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={item.discount_pct}
                      onChange={e => updateItem(idx, 'discount_pct', e.target.value)}
                      className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <span className="text-sm font-semibold text-erp-primary">{fmtQAR(item.line_total)}</span>
                </div>
              </div>
            );
          })}

          {/* Totals */}
          <div className="border-t border-erp-border pt-3 space-y-1">
            <div className="flex justify-between text-sm text-erp-muted">
              <span>{ar ? 'المجموع قبل الضريبة' : 'Subtotal'}</span>
              <span>{fmtQAR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm text-erp-muted">
              <span>{ar ? 'ضريبة القيمة المضافة (5%)' : 'VAT (5%)'}</span>
              <span>{fmtQAR(vatAmount)}</span>
            </div>
            <div className="flex justify-between font-bold text-erp-text">
              <span>{ar ? 'الإجمالي' : 'Total'}</span>
              <span className="text-erp-primary">{fmtQAR(total)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        <div className="bg-white rounded-xl border border-erp-border p-4">
          <FormField label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea
              value={form.notes}
              onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              rows={2}
              placeholder={ar ? 'ملاحظات اختيارية' : 'Optional notes'}
            />
          </FormField>
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white py-4 rounded-xl font-semibold text-base transition-colors disabled:opacity-50"
        >
          {saving ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> {ar ? 'جاري الإصدار...' : 'Posting...'}</>
          ) : (
            ar ? `إصدار الفاتورة — ${fmtQAR(total)}` : `Post Invoice — ${fmtQAR(total)}`
          )}
        </button>
      </div>
    </Shell>
  );
}
