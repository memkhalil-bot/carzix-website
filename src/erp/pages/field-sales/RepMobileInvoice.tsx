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
}

interface LineItem {
  variant_id: string;
  quantity: number;
  unit_price: number;
  discount_pct: number;
  line_total: number;
}

interface Customer { id: string; name: string; name_ar: string | null; customer_number: string; price_tier_id: string | null }

type Step = 'form' | 'confirm' | 'done';

export function RepMobileInvoice() {
  const { lang } = useLang();
  const { user, employee } = useAuth();
  const ar = lang === 'ar';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [custody, setCustody] = useState<CustodyItem[]>([]);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState('CARZIX');
  const [defaultTier, setDefaultTier] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [pricingError, setPricingError] = useState('');
  // Financial posting stays locked until the atomic backend is migrated and verified.
  const postingReady = false;
  const isRepresentative = employee?.roles.includes('sales_rep') ?? false;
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
        supabase.from('customers').select('id,name,name_ar,customer_number,price_tier_id').eq('is_active', true).order('name').limit(500),
        supabase.from('rep_stock_custody')
          .select('variant_id,quantity_held,product_variants(sku,size,products(name,name_ar))')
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
        sku: r.product_variants?.sku ?? '',
      })));
      const loadError = custRes.error ?? custodyRes.error ?? sessRes.error;
      if (loadError) setMsg(loadError.message);
      setSessionId(sessRes.data?.id ?? null);
      const { data: defaultPriceTier, error: tierError } = await supabase.from('price_tiers').select('id').eq('is_default',true).eq('is_active',true).maybeSingle();
      if (tierError) setMsg(tierError.message);
      setDefaultTier(defaultPriceTier?.id ?? null);

      // Company name — fetch from settings with graceful fallback
      supabase
        .from('company_settings')
        .select('company_name, company_name_ar')
        .limit(1)
        .maybeSingle()
        .then(({ data: cs }) => {
          if (cs) {
            const name = ar ? ((cs as any).company_name_ar || (cs as any).company_name) : (cs as any).company_name;
            if (name) setCompanyName(name as string);
          }
        }, () => { /* silently keep 'CARZIX' */ });
    } finally {
      setLoading(false);
    }
  }, [ar, user?.id]);

  useEffect(() => { load(); }, [load]);

  const tierId = customers.find(c => c.id === form.customer_id)?.price_tier_id ?? defaultTier;
  useEffect(() => {
    let active = true;
    setPrices({});
    setPricingError('');
    if (!form.customer_id || !tierId) return;
    supabase.from('variant_prices').select('variant_id,unit_price,effective_from')
      .eq('price_tier_id',tierId).eq('is_approved',true).eq('currency','QAR')
      .lte('effective_from',form.issue_date).or('effective_to.is.null,effective_to.gte.'+form.issue_date)
      .order('effective_from',{ascending:false})
      .then(({data,error}) => {
        if (!active) return;
        if (error) { setPricingError(error.message); return; }
        const next: Record<string,number> = {};
        for (const row of data ?? []) if (!(row.variant_id in next)) next[row.variant_id] = Number(row.unit_price);
        setPrices(next);
      });
    return () => { active = false; };
  }, [form.customer_id, form.issue_date, tierId]);
  useEffect(() => {
    setItems(current => current.map(item => {
      const unit_price = prices[item.variant_id] ?? 0;
      return {...item, unit_price, discount_pct:0, line_total:Number((item.quantity*unit_price).toFixed(3))};
    }));
  }, [prices]);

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
          next.unit_price = prices[String(val)] ?? 0;
        }
        return recalcLine(next);
      });
      return updated;
    });
  };

  const addItem = () => setItems(p => [...p, { variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
  const removeItem = (idx: number) => setItems(p => p.filter((_, i) => i !== idx));

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const vatRate = 0;
  const vatAmount = parseFloat((subtotal * vatRate).toFixed(3));
  const total = parseFloat((subtotal + vatAmount).toFixed(3));

  const selectedCustomer = customers.find(c => c.id === form.customer_id);

  const handleSubmit = async () => {
    if (!postingReady || !isRepresentative) { setMsg(ar ? 'إصدار الفواتير الميدانية متوقف حتى اكتمال التحقق المحاسبي.' : 'Field invoice posting is unavailable pending accounting verification.'); return; }
    if (!sessionId) { setMsg(ar ? 'ابدأ جلسة العمل أولاً' : 'Start a work session first'); return; }
    if (items.some(i => !(i.variant_id in prices) || i.unit_price !== prices[i.variant_id] || i.unit_price <= 0)) { setMsg(ar ? 'لا يوجد سعر معتمد لبعض الأصناف' : 'Some items have no approved price'); return; }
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
          vat_amount: vatAmount,
          total_amount: total,
          notes: form.notes || null,
          rep_session_id: sessionId,
        })
        .select('id,invoice_number')
        .single();
      if (ie) throw ie;

      // 3. Insert invoice items (description is NOT NULL)
      const { error: liErr } = await supabase.from('sales_invoice_items').insert(
        items.map(item => {
          const c = custody.find(ci => ci.variant_id === item.variant_id);
          return {
            invoice_id: inv.id,
            variant_id: item.variant_id,
            description: c?.product_name || item.variant_id,
            quantity: item.quantity,
            unit_price: item.unit_price,
            discount_pct: item.discount_pct,
            line_total: item.line_total,
          };
        })
      );
      if (liErr) throw liErr;

      // 4. Post the field invoice: atomically deducts custody, creates journal entries,
      //    records payment for cash/card, calculates commission.
      const rpcMethod = form.payment_method === 'pos' ? 'card' : form.payment_method;
      const { data: postResult, error: postErr } = await supabase.rpc('post_field_invoice', {
        p_invoice_id: inv.id,
        p_employee_id: employeeId,
        p_session_id: sessionId ?? null,
        p_visit_id: null,
        p_payment_method: rpcMethod,
      });
      if (postErr) throw postErr;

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

  const paymentMethodLabel = (method: string): { en: string; ar: string } => {
    const map: Record<string, { en: string; ar: string }> = {
      cash:          { en: 'Cash', ar: 'نقدي' },
      card:          { en: 'Card', ar: 'بطاقة بنكية' },
      pos:           { en: 'Card (POS)', ar: 'POS بطاقة' },
      bank_transfer: { en: 'Bank Transfer', ar: 'تحويل بنكي' },
      credit:        { en: 'Credit (Receivable)', ar: 'آجل (مديونية)' },
    };
    return map[method] ?? { en: method, ar: method };
  };

  const handleShare = async () => {
    if (!result) return;
    const customerName = selectedCustomer?.name || '';
    const customerNameAr = selectedCustomer?.name_ar || selectedCustomer?.name || '';
    const pmLabel = paymentMethodLabel(form.payment_method);

    // Build a bilingual invoice message — no Vercel/ERP URLs exposed
    const itemLines = items.map(i => {
      const c = custody.find(c => c.variant_id === i.variant_id);
      const name = c?.product_name ?? i.variant_id;
      const disc = i.discount_pct > 0 ? ` (-${i.discount_pct}%)` : '';
      return `• ${name}: ${i.quantity} × ${fmtQAR(i.unit_price)}${disc} = ${fmtQAR(i.line_total)}`;
    }).join('\n');

    const text = [
      `*${companyName}*`,
      ar ? 'فاتورة رسمية | Official Invoice' : 'Official Invoice | فاتورة رسمية',
      '',
      `${ar ? 'الفاتورة' : 'Invoice'}: ${result.invoice_number}`,
      `${ar ? 'التاريخ' : 'Date'}: ${form.issue_date}`,
      `${ar ? 'العميل' : 'Customer'}: ${ar ? customerNameAr : customerName}`,
      '',
      ar ? 'المنتجات / Products:' : 'Products / المنتجات:',
      itemLines,
      '',
      `${ar ? 'المجموع قبل الضريبة' : 'Subtotal'}: ${fmtQAR(subtotal)}`,
      `${ar ? `ضريبة (${(vatRate * 100).toFixed(0)}%)` : `VAT (${(vatRate * 100).toFixed(0)}%)`}: ${fmtQAR(vatAmount)}`,
      `*${ar ? 'الإجمالي' : 'Total'}: ${fmtQAR(result.total)}*`,
      '',
      `${ar ? 'طريقة الدفع' : 'Payment'}: ${ar ? pmLabel.ar : pmLabel.en} ✅`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ text, title: `${companyName} — ${result.invoice_number}` });
        return;
      } catch { /* fall through to WhatsApp */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handlePrint = () => {
    if (!result) return;
    const customerName = ar
      ? (selectedCustomer?.name_ar || selectedCustomer?.name || '')
      : (selectedCustomer?.name || '');
    const pmLabel = paymentMethodLabel(form.payment_method);
    const rows = items.map(i => {
      const c = custody.find(c => c.variant_id === i.variant_id);
      const name = c?.product_name ?? '';
      return `<tr>
        <td>${name}</td>
        <td style="text-align:center">${i.quantity}</td>
        <td style="text-align:right">${fmtQAR(i.unit_price)}</td>
        <td style="text-align:center">${i.discount_pct > 0 ? i.discount_pct + '%' : '—'}</td>
        <td style="text-align:right"><strong>${fmtQAR(i.line_total)}</strong></td>
      </tr>`;
    }).join('');

    const html = `
      <style>
        body { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 0; padding: 16px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 2px solid #0F4C75; }
        .company { font-size: 20px; font-weight: bold; color: #0F4C75; }
        .invoice-meta { text-align: right; }
        .invoice-meta .num { font-size: 16px; font-weight: bold; }
        .section { margin: 12px 0; }
        .section-title { font-size: 10px; color: #64748B; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; }
        th { background: #F5F7FA; color: #64748B; font-size: 10px; text-transform: uppercase; padding: 6px 8px; text-align: left; border-bottom: 1px solid #E2E8F0; }
        td { padding: 6px 8px; border-bottom: 1px solid #F0F0F0; vertical-align: top; }
        .totals { margin-top: 8px; border-top: 1px solid #E2E8F0; padding-top: 8px; }
        .totals-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: 12px; }
        .totals-row.grand { font-size: 14px; font-weight: bold; color: #0F4C75; border-top: 2px solid #0F4C75; padding-top: 6px; margin-top: 4px; }
        .footer { margin-top: 24px; padding-top: 12px; border-top: 1px solid #E2E8F0; font-size: 10px; color: #64748B; text-align: center; }
        .paid-badge { display: inline-block; background: #dcfce7; color: #16a34a; border-radius: 4px; padding: 2px 8px; font-size: 10px; font-weight: bold; margin-top: 4px; }
      </style>
      <div class="header">
        <div>
          <div class="company">${companyName}</div>
          <div style="font-size:10px;color:#64748B;margin-top:2px">${ar ? 'فاتورة ضريبية' : 'Tax Invoice'}</div>
        </div>
        <div class="invoice-meta">
          <div class="num">${result.invoice_number}</div>
          <div style="color:#64748B;margin-top:2px">${form.issue_date}</div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">${ar ? 'معلومات العميل' : 'Customer'}</div>
        <strong>${customerName}</strong>
        ${selectedCustomer?.customer_number ? `<div style="color:#64748B;font-size:10px">${selectedCustomer.customer_number}</div>` : ''}
      </div>

      <table>
        <thead>
          <tr>
            <th>${ar ? 'المنتج' : 'Product'}</th>
            <th style="text-align:center">${ar ? 'الكمية' : 'Qty'}</th>
            <th style="text-align:right">${ar ? 'السعر' : 'Unit Price'}</th>
            <th style="text-align:center">${ar ? 'الخصم' : 'Disc.'}</th>
            <th style="text-align:right">${ar ? 'الإجمالي' : 'Total'}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="totals">
        <div class="totals-row"><span>${ar ? 'المجموع قبل الضريبة' : 'Subtotal'}</span><span>${fmtQAR(subtotal)}</span></div>
        <div class="totals-row"><span>${ar ? `ضريبة القيمة المضافة (${(vatRate * 100).toFixed(0)}%)` : `VAT (${(vatRate * 100).toFixed(0)}%)`}</span><span>${fmtQAR(vatAmount)}</span></div>
        <div class="totals-row grand"><span>${ar ? 'الإجمالي' : 'Total'}</span><span>${fmtQAR(result.total)}</span></div>
      </div>

      <div class="section" style="margin-top:16px">
        <div class="section-title">${ar ? 'طريقة الدفع' : 'Payment'}</div>
        <span>${ar ? pmLabel.ar : pmLabel.en}</span>
        <span class="paid-badge">${ar ? 'مدفوع' : 'PAID'}</span>
      </div>

      ${form.notes ? `<div class="section"><div class="section-title">${ar ? 'ملاحظات' : 'Notes'}</div><p style="color:#374151">${form.notes}</p></div>` : ''}

      <div class="footer">
        ${companyName} &mdash; ${ar ? 'مُصدرة من نظام CARZIX ERP' : 'Issued via CARZIX ERP'}
      </div>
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

        {!postingReady && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 p-3 text-sm">{ar ? 'معاينة فقط: إصدار الفواتير متوقف لحين تأمين الربط المحاسبي والمخزني.' : 'Preview only: posting is disabled until accounting and inventory integration is verified.'}</p>}
        {pricingError && <p role="alert" className="text-red-700 text-sm">{pricingError}</p>}
        {!sessionId && (
          <div className="bg-orange-50 border border-orange-200 text-orange-700 rounded-lg px-4 py-3 text-sm">
            {ar ? 'تنبيه: لم تبدأ جلسة عمل. يُنصح ببدء العمل أولاً.' : 'Note: No active work session. Consider starting your work day first.'}
          </div>
        )}

        {/* Customer */}
        <div className="bg-white rounded-xl border border-erp-border p-4 space-y-3">
          <h3 className="font-semibold text-erp-text">{ar ? 'بيانات العميل' : 'Customer'}</h3>
          <FormField as="custom" label={ar ? 'العميل' : 'Customer'} required>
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
            <FormField as="custom" label={ar ? 'التاريخ' : 'Date'}>
            <input
                type="date"
                value={form.issue_date}
                onChange={e => setForm(p => ({ ...p, issue_date: e.target.value }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              />
            </FormField>
            <FormField as="custom" label={ar ? 'طريقة الدفع' : 'Payment'}>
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
            <FormField as="custom" label={ar ? 'رقم المرجع' : 'Reference #'}>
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
                      value={item.variant_id in prices ? item.unit_price : ''}
                      placeholder={ar ? 'غير معتمد' : 'No approved price'}
                      readOnly
                      aria-readonly="true"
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
                      readOnly
                      aria-readonly="true"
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
            <div className="flex justify-between font-bold text-erp-text">
              <span>{ar ? 'الإجمالي' : 'Total'}</span>
              <span className="text-erp-primary">{fmtQAR(total)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        <div className="bg-white rounded-xl border border-erp-border p-4">
          <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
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
          disabled={saving || !postingReady || !isRepresentative}
          className="w-full flex items-center justify-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white py-4 rounded-xl font-semibold text-base transition-colors disabled:opacity-50"
        >
          {saving ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> {ar ? 'جاري الإصدار...' : 'Posting...'}</>
          ) : (
            !postingReady ? (ar ? 'الإصدار متوقف مؤقتاً' : 'Posting temporarily unavailable') : (ar ? `إصدار الفاتورة — ${fmtQAR(total)}` : `Post Invoice — ${fmtQAR(total)}`)
          )}
        </button>
      </div>
    </Shell>
  );
}
