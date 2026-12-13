import type { Database } from "@/lib/types";
import { CompanyIdentity, useCompanySettings, useProductThumbnails, ProductThumbnail } from "@/components/admin/CommercialDocument";
import { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Plus, Pencil, Trash2, Download, Search, X, Loader2,
  Building2, CreditCard, Receipt, TrendingUp, Printer,
  Wallet, CircleDollarSign, History, ChevronLeft, FileText,
} from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { inputStyle, LabelEl } from "@/components/admin/formControls";
import { SectionHeader, StatStrip } from "@/components/admin/SectionHeader";
import { Th, Td, TableWrap, EmptyState, LoadingState } from "@/components/admin/AdminTable";

// ─── Local types ─────────────────────────────────────────────────────────────

interface FactoryPayable {
  id: string;
  created_at: string;
  updated_at: string;
  supplier_name: string;
  supplier_name_ar: string | null;
  invoice_ref: string | null;
  invoice_date: string | null;
  due_date: string | null;
  currency: string;
  total_amount: number;
  amount_paid: number;
  status: string;
  category: string | null;
  description: string | null;
  notes: string | null;
}

interface FactoryPayablePayment {
  id: string;
  created_at: string;
  payable_id: string;
  payment_date: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  notes: string | null;
}

interface Expense {
  id: string;
  created_at: string;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  currency: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
}

interface SalesInvoice {
  id: string;
  created_at: string;
  updated_at: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  customer_name: string;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  quotation_id: string | null;
  language: string;
  status: string;
  currency: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  amount_paid: number;
  payment_terms: string | null;
  delivery_terms: string | null;
  notes: string | null;
  stock_deducted: boolean;
  stock_returned: boolean;
}

interface SalesInvoicePayment {
  id: string;
  created_at: string;
  invoice_id: string;
  installment_id: string | null;
  payment_number: string;
  payment_date: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  notes: string | null;
  is_legacy: boolean;
}

interface SalesInvoiceInstallment {
  id: string;
  created_at: string;
  updated_at: string;
  invoice_id: string;
  installment_seq: number;
  due_date: string;
  amount_due: number;
  currency: string;
  notes: string | null;
  status: string;
}

interface SalesInvoiceItem {
  id: string;
  created_at: string;
  invoice_id: string;
  product_id: string | null;
  inventory_id: string | null;
  product_name: string;
  product_name_ar: string | null;
  description: string | null;
  quantity: number;
  unit: string | null;
  unit_price: number;
  discount_percent: number;
  discount_amount: number;
  line_total: number;
}

interface InvoiceLine {
  _k: number;
  inventory_id: string | null;
  product_name: string;
  product_name_ar: string;
  description: string;
  quantity: string;
  unit: string;
  unit_price: string;
  discount_percent: string;
}

interface InvPickerItem {
  id: string;
  product_name: string;
  product_name_ar: string | null;
  sku: string | null;
  unit: string | null;
  quantity_in_stock: number;
  is_active: boolean;
  price_list: { selling_price: number | null } | null;
}

type FinanceSubTab = "payables" | "expenses" | "invoices" | "summary";

// ─── Constants ────────────────────────────────────────────────────────────────

const PAYABLE_CATEGORIES = [
  { key: "purchase", ar: "مشتريات",  en: "Purchase" },
  { key: "shipping", ar: "شحن",      en: "Shipping" },
  { key: "customs",  ar: "جمارك",    en: "Customs" },
  { key: "samples",  ar: "عينات",    en: "Samples" },
  { key: "other",    ar: "أخرى",     en: "Other" },
];

const EXPENSE_CATEGORIES = [
  { key: "marketing",  ar: "تسويق",   en: "Marketing" },
  { key: "admin",      ar: "إدارة",   en: "Admin" },
  { key: "purchases",  ar: "مشتريات", en: "Purchases" },
  { key: "shipping",   ar: "شحن",     en: "Shipping" },
  { key: "customs",    ar: "جمارك",   en: "Customs" },
  { key: "samples",    ar: "عينات",   en: "Samples" },
  { key: "commission", ar: "عمولات",  en: "Commission" },
  { key: "other",      ar: "أخرى",    en: "Other" },
];

const PAYMENT_METHODS = [
  { key: "bank",   ar: "تحويل بنكي", en: "Bank Transfer" },
  { key: "cash",   ar: "نقداً",      en: "Cash" },
  { key: "cheque", ar: "شيك",        en: "Cheque" },
  { key: "other",  ar: "أخرى",       en: "Other" },
];

const INVOICE_PAYMENT_METHODS = [
  { key: "bank",   ar: "تحويل بنكي", en: "Bank Transfer" },
  { key: "cash",   ar: "نقداً",      en: "Cash" },
  { key: "cheque", ar: "شيك",        en: "Cheque" },
  { key: "card",   ar: "بطاقة",      en: "Card" },
  { key: "other",  ar: "أخرى",       en: "Other" },
];

const PAYABLE_STATUS: Record<string, { color: string; bg: string; ar: string; en: string }> = {
  unpaid:         { color: C.danger,   bg: C.danger  + "1a", ar: "غير مدفوع",    en: "Unpaid" },
  partially_paid: { color: C.warning,  bg: C.warning + "1a", ar: "مدفوع جزئياً", en: "Partially Paid" },
  paid:           { color: C.success,  bg: C.success + "1a", ar: "مدفوع",        en: "Paid" },
  cancelled:      { color: C.mutedDim, bg: C.surface2,        ar: "ملغي",         en: "Cancelled" },
};

const INVOICE_STATUS: Record<string, { color: string; bg: string; ar: string; en: string }> = {
  draft:          { color: C.muted,    bg: C.surface2,        ar: "مسودة",         en: "Draft" },
  issued:         { color: C.action,   bg: C.actionDim,       ar: "صادرة",         en: "Issued" },
  paid:           { color: C.success,  bg: C.success + "1a",  ar: "مدفوعة",        en: "Paid" },
  partially_paid: { color: C.warning,  bg: C.warning + "1a",  ar: "مدفوعة جزئياً", en: "Partially Paid" },
  cancelled:      { color: C.mutedDim, bg: C.surface2,         ar: "ملغية",         en: "Cancelled" },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtQAR(n: number): string {
  return n.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.includes("T") ? iso : iso + "T00:00:00");
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

async function generateInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const { data } = await supabase
    .from("sales_invoices")
    .select("invoice_number")
    .ilike("invoice_number", `INV-${year}-%`)
    .order("created_at", { ascending: false })
    .limit(1);
  const last = data?.[0]?.invoice_number ?? "";
  const match = last.match(/INV-\d{4}-(\d+)/);
  const seq = match ? parseInt(match[1]) + 1 : 1;
  return `INV-${year}-${String(seq).padStart(3, "0")}`;
}

function calcLine(line: InvoiceLine): { discAmt: number; lineTotal: number } {
  const qty = parseFloat(line.quantity) || 0;
  const up = parseFloat(line.unit_price) || 0;
  const dp = parseFloat(line.discount_percent) || 0;
  const gross = qty * up;
  const discAmt = gross * dp / 100;
  return { discAmt: parseFloat(discAmt.toFixed(2)), lineTotal: parseFloat((gross - discAmt).toFixed(2)) };
}

// ─── StatusBadge ─────────────────────────────────────────────────────────────

function StatusBadge({ color, bg, label }: { color: string; bg: string; label: string }) {
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap"
      style={{ color, background: bg }}
    >
      {label}
    </span>
  );
}

// ─── Feedback toast ───────────────────────────────────────────────────────────

function Feedback({ msg }: { msg: { type: "success" | "error"; text: string } | null }) {
  if (!msg) return null;
  const ok = msg.type === "success";
  return (
    <div
      className="mb-3 px-4 py-2.5 rounded-lg text-sm flex items-center gap-2"
      style={{
        background: ok ? C.success + "14" : C.danger + "14",
        border: `1px solid ${ok ? C.success : C.danger}33`,
        color: ok ? C.success : C.danger,
      }}
    >
      {msg.text}
    </div>
  );
}

// ─── Modal shell ─────────────────────────────────────────────────────────────

function Modal({ title, onClose, children, wide = false }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.35)" }}>
      <div
        className="relative flex flex-col rounded-xl w-full overflow-hidden"
        style={{
          background: C.surface,
          boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
          maxWidth: wide ? 760 : 520,
          maxHeight: "92vh",
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5 shrink-0"
          style={{ borderBottom: `1px solid ${C.border}` }}
        >
          <h3 className="text-sm font-semibold" style={{ color: C.text }}>{title}</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100 transition-colors">
            <X size={15} style={{ color: C.mutedDim }} />
          </button>
        </div>
        <div className="overflow-y-auto p-5 flex-1">
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── Shared form field helpers ────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <LabelEl>{label}</LabelEl>
      {children}
    </div>
  );
}

function Row2({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>;
}

// ─── PayableModal ─────────────────────────────────────────────────────────────

interface PayableForm {
  supplier_name: string;
  supplier_name_ar: string;
  invoice_ref: string;
  invoice_date: string;
  due_date: string;
  total_amount: string;
  category: string;
  description: string;
  notes: string;
  status: string;
}

const EMPTY_PAYABLE: PayableForm = {
  supplier_name: "", supplier_name_ar: "", invoice_ref: "",
  invoice_date: todayStr(), due_date: "", total_amount: "",
  category: "purchase", description: "", notes: "", status: "unpaid",
};

function PayableModal({
  lang, initial, onSave, onClose,
}: {
  lang: Lang;
  initial: PayableForm | null;
  onSave: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<PayableForm>(initial ?? { ...EMPTY_PAYABLE });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inp = inputStyle();

  function set(k: keyof PayableForm, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function handleSave() {
    if (!form.supplier_name.trim()) { setErr(lang === "ar" ? "اسم المورد مطلوب." : "Supplier name is required."); return; }
    const amt = parseFloat(form.total_amount);
    if (isNaN(amt) || amt < 0) { setErr(lang === "ar" ? "المبلغ غير صحيح." : "Invalid amount."); return; }
    setSaving(true);
    setErr(null);
    const payload = {
      supplier_name: form.supplier_name.trim(),
      supplier_name_ar: form.supplier_name_ar.trim() || null,
      invoice_ref: form.invoice_ref.trim() || null,
      invoice_date: form.invoice_date || null,
      due_date: form.due_date || null,
      total_amount: amt,
      category: form.category || null,
      description: form.description.trim() || null,
      notes: form.notes.trim() || null,
      status: form.status,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let error: any;
    if (initial) {
      ({ error } = await supabase.from("factory_payables").update(payload).eq("id", (initial as unknown as { _id: string })._id));
    } else {
      ({ error } = await supabase.from("factory_payables").insert({ ...payload, amount_paid: 0 }));
    }
    setSaving(false);
    if (error) { setErr(t("finPayableSaveErr", lang)); return; }
    onSave();
  }

  const isEdit = !!initial;

  return (
    <Modal title={isEdit ? t("finEditPayable", lang) : t("finNewPayable", lang)} onClose={onClose}>
      <div className="space-y-3">
        {err && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</div>}
        <Row2>
          <Field label={t("finSupplierName", lang) + " (EN)"}>
            <input style={inp} value={form.supplier_name} onChange={(e) => set("supplier_name", e.target.value)} />
          </Field>
          <Field label={t("finSupplierName", lang) + " (AR)"}>
            <input style={{ ...inp, direction: "rtl" }} value={form.supplier_name_ar} onChange={(e) => set("supplier_name_ar", e.target.value)} />
          </Field>
        </Row2>
        <Row2>
          <Field label={t("finInvoiceRef", lang)}>
            <input style={inp} value={form.invoice_ref} onChange={(e) => set("invoice_ref", e.target.value)} />
          </Field>
          <Field label={t("finPayableCategory", lang)}>
            <select style={{ ...inp, height: 36 }} value={form.category} onChange={(e) => set("category", e.target.value)}>
              {PAYABLE_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>{c[lang]}</option>
              ))}
            </select>
          </Field>
        </Row2>
        <Row2>
          <Field label={t("finInvoiceDate", lang)}>
            <input type="date" style={inp} value={form.invoice_date} onChange={(e) => set("invoice_date", e.target.value)} />
          </Field>
          <Field label={t("finDueDate", lang)}>
            <input type="date" style={inp} value={form.due_date} onChange={(e) => set("due_date", e.target.value)} />
          </Field>
        </Row2>
        <Row2>
          <Field label={t("finTotalAmount", lang)}>
            <input type="number" min="0" step="0.01" style={inp} value={form.total_amount} onChange={(e) => set("total_amount", e.target.value)} />
          </Field>
          <Field label={lang === "ar" ? "الحالة" : "Status"}>
            <select style={{ ...inp, height: 36 }} value={form.status} onChange={(e) => set("status", e.target.value)}>
              {Object.entries(PAYABLE_STATUS).map(([k, v]) => (
                <option key={k} value={k}>{v[lang]}</option>
              ))}
            </select>
          </Field>
        </Row2>
        <Field label={t("description", lang)}>
          <input style={inp} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label={t("notes", lang)}>
          <textarea
            rows={2}
            style={{ ...inp, height: "auto", resize: "vertical" }}
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg border transition-colors"
            style={{ borderColor: C.border, color: C.muted, background: C.surface }}
          >
            {t("cancel", lang)}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-60"
            style={{ background: C.action, color: "#fff" }}
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            {t("finSavePayable", lang)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── PaymentHistoryModal ──────────────────────────────────────────────────────

function PaymentHistoryModal({
  lang, payable, onClose, onUpdated,
}: {
  lang: Lang;
  payable: FactoryPayable;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [payments, setPayments] = useState<FactoryPayablePayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ payment_date: todayStr(), amount: "", method: "bank", reference: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [fb, setFb] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const inp = inputStyle();

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("factory_payable_payments")
      .select("*")
      .eq("payable_id", payable.id)
      .order("payment_date", { ascending: false });
    setPayments(data ?? []);
    setLoading(false);
  }, [payable.id]);

  useEffect(() => { load(); }, [load]);

  function showFb(type: "success" | "error", text: string) {
    setFb({ type, text });
    setTimeout(() => setFb(null), 3000);
  }

  async function handleAddPayment() {
    const amt = parseFloat(form.amount);
    if (isNaN(amt) || amt <= 0) return;
    setSaving(true);
    const { error: insertErr } = await supabase.from("factory_payable_payments").insert({
      payable_id: payable.id,
      payment_date: form.payment_date,
      amount: amt,
      method: form.method,
      reference: form.reference.trim() || null,
      notes: form.notes.trim() || null,
    });
    if (insertErr) { setSaving(false); showFb("error", t("finPaymentSaveErr", lang)); return; }

    // Re-sum payments and update payable
    const { data: allPay } = await supabase
      .from("factory_payable_payments")
      .select("amount")
      .eq("payable_id", payable.id);
    const totalPaid = (allPay ?? []).reduce((sum, p) => sum + p.amount, 0);
    const newStatus =
      totalPaid <= 0 ? "unpaid"
      : totalPaid >= payable.total_amount ? "paid"
      : "partially_paid";
    await supabase.from("factory_payables").update({ amount_paid: totalPaid, status: newStatus }).eq("id", payable.id);

    setSaving(false);
    setForm({ payment_date: todayStr(), amount: "", method: "bank", reference: "", notes: "" });
    setAdding(false);
    showFb("success", t("finPaymentSaved", lang));
    load();
    onUpdated();
  }

  const remaining = payable.total_amount - payable.amount_paid;

  return (
    <Modal title={`${t("finPaymentHistory", lang)} — ${payable.supplier_name}`} onClose={onClose} wide>
      <Feedback msg={fb} />
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[
          { label: t("finTotalAmount", lang), val: fmtQAR(payable.total_amount), accent: C.text },
          { label: t("finAmountPaid", lang),  val: fmtQAR(payable.amount_paid),  accent: C.success },
          { label: t("finRemaining", lang),   val: fmtQAR(remaining),            accent: remaining > 0 ? C.danger : C.success },
        ].map((s) => (
          <div key={s.label} className="rounded-lg px-3 py-2.5 text-center" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
            <p className="text-base font-bold tabular-nums" style={{ color: s.accent }}>{s.val}</p>
            <p className="text-[10px] uppercase tracking-wider font-semibold mt-0.5" style={{ color: C.mutedDim }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Payment history */}
      {loading ? <LoadingState /> : payments.length === 0 ? (
        <EmptyState message={t("finNoPayments", lang)} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th lang={lang}>{t("finPaymentDate", lang)}</Th>
              <Th lang={lang}>{t("finPaymentAmount", lang)}</Th>
              <Th lang={lang}>{t("finPaymentMethod", lang)}</Th>
              <Th lang={lang}>{t("finPaymentRef", lang)}</Th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const m = PAYMENT_METHODS.find((x) => x.key === p.method);
              return (
                <tr key={p.id}>
                  <Td>{fmtDate(p.payment_date)}</Td>
                  <Td><span className="font-semibold tabular-nums" style={{ color: C.success }}>QAR {fmtQAR(p.amount)}</span></Td>
                  <Td>{m ? m[lang] : p.method}</Td>
                  <Td>{p.reference ?? "—"}</Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {/* Add payment form */}
      {adding ? (
        <div className="mt-4 rounded-lg p-4 space-y-3" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("finRecordPayment", lang)}</p>
          <Row2>
            <Field label={t("finPaymentDate", lang)}>
              <input type="date" style={inp} value={form.payment_date} onChange={(e) => setForm((f) => ({ ...f, payment_date: e.target.value }))} />
            </Field>
            <Field label={t("finPaymentAmount", lang)}>
              <input type="number" min="0" step="0.01" style={inp} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
            </Field>
          </Row2>
          <Row2>
            <Field label={t("finPaymentMethod", lang)}>
              <select style={{ ...inp, height: 36 }} value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>
                {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m[lang]}</option>)}
              </select>
            </Field>
            <Field label={t("finPaymentRef", lang)}>
              <input style={inp} value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
            </Field>
          </Row2>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setAdding(false)}
              className="px-3 py-1.5 text-xs rounded border transition-colors"
              style={{ borderColor: C.border, color: C.muted, background: C.surface }}
            >
              {t("cancel", lang)}
            </button>
            <button
              onClick={handleAddPayment}
              disabled={saving}
              className="px-3 py-1.5 text-xs font-semibold rounded flex items-center gap-1 disabled:opacity-60"
              style={{ background: C.action, color: "#fff" }}
            >
              {saving && <Loader2 size={11} className="animate-spin" />}
              {t("save", lang)}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <button
            onClick={() => setAdding(true)}
            className="px-3 py-1.5 text-xs font-semibold rounded flex items-center gap-1.5"
            style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}33` }}
          >
            <Plus size={13} />
            {t("finRecordPayment", lang)}
          </button>
        </div>
      )}
    </Modal>
  );
}

// ─── InvoicePaymentHistoryModal ───────────────────────────────────────────────

type InstallmentDraft = { seq: number; due_date: string; amount_due: string };

function InvoicePaymentHistoryModal({
  lang, invoice, onClose, onUpdated,
}: {
  lang: Lang;
  invoice: SalesInvoice;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [claims,setClaims] = useState<Database["public"]["Tables"]["invoice_payment_claims"]["Row"][]>([]);
  const [evidence,setEvidence] = useState<File | null>(null);
  const [uploadedPath,setUploadedPath] = useState<string | null>(null);
  const [receivedBy,setReceivedBy] = useState("");
  const [reviewing,setReviewing] = useState(false);
  const [receipt,setReceipt] = useState<SalesInvoicePayment | null>(null);
  const [payments, setPayments] = useState<SalesInvoicePayment[]>([]);
  const [installments, setInstallments] = useState<SalesInvoiceInstallment[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  // One idempotency key per payment intent — generated when the form opens,
  // reused on retries (network error / DB error), reset only on success or cancel.
  const [paymentIdemKey, setPaymentIdemKey] = useState(() => crypto.randomUUID());
  const [managingSchedule, setManagingSchedule] = useState(false);
  const [draftRows, setDraftRows] = useState<InstallmentDraft[]>([]);
  const [schedSaving, setSchedSaving] = useState(false);
  const [form, setForm] = useState({
    payment_date: todayStr(), amount: "", method: "bank",
    reference: "", notes: "", installment_id: "",
  });
  const [saving, setSaving] = useState(false);
  const [fb, setFb] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const inp = inputStyle();

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: pData }, { data: iData }, {data: claimData,error: claimError}] = await Promise.all([
      supabase.from("sales_invoice_payments").select("*").eq("invoice_id", invoice.id).order("payment_date", { ascending: false }),
      supabase.from("sales_invoice_installments").select("*").eq("invoice_id", invoice.id).order("installment_seq"),
      supabase.from("invoice_payment_claims").select("*").eq("invoice_id",invoice.id).order("submitted_at",{ascending:false}),
    ]);
    setClaims(claimData ?? []);
    if (claimError) setFb({type:"error",text:claimError.message});
    setPayments(pData ?? []);
    setInstallments(iData ?? []);
    setLoading(false);
  }, [invoice.id]);

  useEffect(() => { load(); }, [load]);

  function showFb(type: "success" | "error", text: string) {
    setFb({ type, text });
    setTimeout(() => setFb(null), 4000);
  }

  // ── Installment schedule editor ─────────────────────────────────────────────
  function openScheduleEditor() {
    const hasPayments = payments.some((p) => p.installment_id);
    if (hasPayments) { showFb("error", t("finScheduleHasPayments", lang)); return; }
    setDraftRows(
      installments.length > 0
        ? installments.filter((i) => i.status !== "cancelled").map((i) => ({
            seq: i.installment_seq, due_date: i.due_date, amount_due: String(i.amount_due),
          }))
        : [{ seq: 1, due_date: todayStr(), amount_due: String(invoice.total_amount) }]
    );
    setManagingSchedule(true);
  }

  function addDraftRow() {
    setDraftRows((rows) => [
      ...rows,
      { seq: rows.length + 1, due_date: todayStr(), amount_due: "" },
    ]);
  }

  function removeDraftRow(idx: number) {
    setDraftRows((rows) => rows.filter((_, i) => i !== idx).map((r, i) => ({ ...r, seq: i + 1 })));
  }

  async function saveSchedule(clear: boolean) {
    setSchedSaving(true);
    const payload = clear ? [] : draftRows.map((r) => ({
      seq: r.seq, due_date: r.due_date, amount_due: parseFloat(r.amount_due) || 0,
    }));
    if (!clear) {
      const total = payload.reduce((s, r) => s + (r.amount_due as number), 0);
      if (Math.abs(total - invoice.total_amount) > 0.02) {
        showFb("error", `${t("finScheduleMismatch", lang)}: QAR ${total.toFixed(2)} ≠ QAR ${invoice.total_amount.toFixed(2)}`);
        setSchedSaving(false);
        return;
      }
    }
    const { error } = await supabase.rpc("manage_invoice_installments", {
      p_invoice_id:   invoice.id,
      p_installments: payload,
    });
    setSchedSaving(false);
    if (error) {
      showFb("error", error.message || t("finPaymentSaveErr", lang));
      return;
    }
    setManagingSchedule(false);
    showFb("success", t("finInstallmentSaved", lang));
    load();
  }

  // ── Record payment ───────────────────────────────────────────────────────────
  async function handleAddPayment() {
    const amt = parseFloat(form.amount);
    if (isNaN(amt) || amt <= 0) return;
    setSaving(true);
    let path = uploadedPath;
    try {
      if (evidence && !path) {
        const {data:{user},error:authError} = await supabase.auth.getUser();
        if (authError || !user) throw new Error("Authentication required");
        if (evidence.size > 10485760 || !["image/jpeg","image/png","application/pdf"].includes(evidence.type)) throw new Error(lang==="ar"?"الملف يجب أن يكون PDF أو صورة JPG/PNG بحد أقصى 10MB":"Use PDF, JPG or PNG, maximum 10 MB");
        const ext = evidence.type === "application/pdf" ? "pdf" : evidence.type === "image/png" ? "png" : "jpg";
        path = user.id + "/" + paymentIdemKey + "." + ext;
        const {error} = await supabase.storage.from("payment-evidence").upload(path,evidence,{upsert:false});
        if (error) {
          const {error:existingError} = await supabase.storage.from("payment-evidence").createSignedUrl(path,60);
          if (existingError) throw error;
        }
        setUploadedPath(path);
      }
      const {error} = await supabase.rpc("submit_invoice_payment_claim",{
        p_id:paymentIdemKey,p_invoice_id:invoice.id,p_amount:amt,p_payment_date:form.payment_date,
        p_method:form.method,p_reference:form.reference.trim() || undefined,p_notes:form.notes.trim() || undefined,
        p_installment_id:form.installment_id || undefined,p_evidence_path:path || undefined,p_received_by:receivedBy.trim() || undefined,
      });
      if (error) throw error;
    } catch (err) {
      setSaving(false);
      showFb("error",(err as {message?:string}).message || t("finPaymentSaveErr",lang));return;
    }
    setSaving(false);
    setEvidence(null);setUploadedPath(null);setReceivedBy("");
    // Success: reset form and generate a fresh key for the next payment intent.
    setPaymentIdemKey(crypto.randomUUID());
    setForm({ payment_date: todayStr(), amount: "", method: "bank", reference: "", notes: "", installment_id: "" });
    setAdding(false);
    showFb("success", lang==="ar"?"تم إرسال إثبات الدفع للمراجعة":"Payment evidence submitted for review");
    load();
  }

  async function reviewClaim(id:string,approve:boolean) {
    const note = approve ? (window.confirm(lang==="ar"?"هل تحققت من وصول المبلغ فعليًا؟":"Confirm that funds have actually been received?") ? "" : null) : window.prompt(lang==="ar"?"سبب الرفض":"Rejection reason");
    if (note===null || (!approve && !note.trim())) return;
    setReviewing(true);
    const {error} = await supabase.rpc("review_invoice_payment_claim",{p_id:id,p_approve:approve,p_note:note || undefined});
    setReviewing(false);
    if(error){showFb("error",error.message);return;}
    showFb("success",lang==="ar"?"تمت المراجعة":"Review saved");load();onUpdated();
  }
  async function viewEvidence(path:string) {
    const {data,error}=await supabase.storage.from("payment-evidence").createSignedUrl(path,120);
    if(error || !data){showFb("error",error?.message || "File unavailable");return;}
    window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const outstanding = invoice.total_amount - totalPaid;
  const pendingInstallments = installments.filter((i) => i.status !== "cancelled" && i.status !== "paid");

  return (
    <Modal title={`${t("finInvoicePayments", lang)} — ${invoice.invoice_number}`} onClose={onClose} wide>
      <Feedback msg={fb} />

      {/* Stat strip */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[
          { label: t("finTotalAmount", lang), val: fmtQAR(invoice.total_amount), accent: C.text },
          { label: t("finCollected", lang),   val: fmtQAR(totalPaid),           accent: C.success },
          { label: t("finOutstanding", lang), val: fmtQAR(outstanding),         accent: outstanding > 0.01 ? C.danger : C.success },
        ].map((s) => (
          <div key={s.label} className="rounded-lg px-3 py-2.5 text-center" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
            <p className="text-base font-bold tabular-nums" style={{ color: s.accent }}>QAR {s.val}</p>
            <p className="text-[10px] uppercase tracking-wider font-semibold mt-0.5" style={{ color: C.mutedDim }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Installment plan */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("finInstallmentPlan", lang)}</p>
          {!["cancelled"].includes(invoice.status) && !managingSchedule && (
            <button onClick={openScheduleEditor} className="px-2 py-1 text-[11px] font-semibold rounded flex items-center gap-1" style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}33` }}>
              <Plus size={11} /> {t("finManageSchedule", lang)}
            </button>
          )}
        </div>

        {/* Schedule editor */}
        {managingSchedule && (
          <div className="rounded-lg p-4 space-y-3 mb-3" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("finManageSchedule", lang)}</p>
            {draftRows.map((row, idx) => (
              <div key={idx} className="flex gap-2 items-end">
                <span className="text-xs font-mono w-5 mt-6 text-center" style={{ color: C.mutedDim }}>{row.seq}</span>
                <Field label={t("finDueDate", lang)}>
                  <input type="date" style={{ ...inp, width: 140 }} value={row.due_date}
                    onChange={(e) => setDraftRows((rs) => rs.map((r, i) => i === idx ? { ...r, due_date: e.target.value } : r))} />
                </Field>
                <Field label={t("finAmountDueLabel", lang)}>
                  <input type="number" min="0" step="0.01" style={{ ...inp, width: 120 }} value={row.amount_due}
                    onChange={(e) => setDraftRows((rs) => rs.map((r, i) => i === idx ? { ...r, amount_due: e.target.value } : r))} />
                </Field>
                <button onClick={() => removeDraftRow(idx)} className="mb-0.5 p-1 rounded text-xs" style={{ color: C.danger, background: C.danger + "1a" }}>✕</button>
              </div>
            ))}
            {/* Total vs invoice */}
            <div className="text-xs pt-1" style={{ color: C.muted }}>
              {t("finScheduleTotal", lang)}: <span className="font-semibold tabular-nums" style={{ color: C.text }}>
                QAR {draftRows.reduce((s, r) => s + (parseFloat(r.amount_due) || 0), 0).toFixed(2)}
              </span>
              {" / "}
              <span className="tabular-nums">QAR {invoice.total_amount.toFixed(2)}</span>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button onClick={addDraftRow} className="px-3 py-1.5 text-xs rounded flex items-center gap-1" style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}33` }}>
                <Plus size={11} /> {t("finAddRow", lang)}
              </button>
              <button onClick={() => saveSchedule(false)} disabled={schedSaving} className="px-3 py-1.5 text-xs font-semibold rounded flex items-center gap-1 disabled:opacity-60" style={{ background: C.action, color: "#fff" }}>
                {schedSaving && <Loader2 size={11} className="animate-spin" />}
                {t("finSaveSchedule", lang)}
              </button>
              <button onClick={() => saveSchedule(true)} disabled={schedSaving} className="px-3 py-1.5 text-xs rounded flex items-center gap-1 disabled:opacity-60" style={{ background: C.danger + "1a", color: C.danger, border: `1px solid ${C.danger}33` }}>
                {t("finClearSchedule", lang)}
              </button>
              <button onClick={() => setManagingSchedule(false)} className="px-3 py-1.5 text-xs rounded border" style={{ borderColor: C.border, color: C.muted, background: C.surface }}>
                {t("cancel", lang)}
              </button>
            </div>
          </div>
        )}

        {installments.length > 0 ? (
          <TableWrap>
            <thead>
              <tr>
                <Th lang={lang}>{t("finInstallmentSeq", lang)}</Th>
                <Th lang={lang}>{t("finDueDate", lang)}</Th>
                <Th lang={lang}>{t("finAmountDue", lang)}</Th>
                <Th lang={lang}>{t("finCollected", lang)}</Th>
                <Th lang={lang}>{t("status", lang)}</Th>
              </tr>
            </thead>
            <tbody>
              {installments.map((inst) => {
                const isOverdueInst = inst.status === "pending" && new Date(inst.due_date) < new Date();
                const paidForInst = payments.filter((p) => p.installment_id === inst.id).reduce((s, p) => s + p.amount, 0);
                return (
                  <tr key={inst.id}>
                    <Td>{inst.installment_seq}</Td>
                    <Td>
                      <span style={{ color: isOverdueInst ? C.danger : C.text }}>
                        {fmtDate(inst.due_date)}
                        {isOverdueInst && (
                          <span className="ml-1 text-[10px] font-semibold" style={{ color: C.danger }}>
                            ({t("finIsOverdue", lang)})
                          </span>
                        )}
                      </span>
                    </Td>
                    <Td><span className="tabular-nums">QAR {fmtQAR(inst.amount_due)}</span></Td>
                    <Td>
                      <span className="tabular-nums" style={{ color: paidForInst > 0 ? C.success : C.mutedDim }}>
                        QAR {fmtQAR(paidForInst)}
                      </span>
                    </Td>
                    <Td>
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold"
                        style={{
                          color:      inst.status === "paid" ? C.success : isOverdueInst ? C.danger : C.warning,
                          background: inst.status === "paid" ? C.success + "1a" : isOverdueInst ? C.danger + "1a" : C.warning + "1a",
                        }}>
                        {inst.status}
                      </span>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        ) : (
          <p className="text-xs" style={{ color: C.mutedDim }}>{t("finNoInstallment", lang)}</p>
        )}
      </div>

      <div className="mb-4">
        <p className="text-xs font-semibold mb-2">{lang==="ar"?"إثباتات الدفع واعتماد المالية":"Payment verification"}</p>
        {claims.map(claim=><div key={claim.id} className="rounded border p-3 mb-2 text-xs space-y-2" style={{borderColor:C.border}}>
          <div className="flex flex-wrap justify-between gap-2"><strong>{claim.currency} {fmtQAR(claim.amount)} — {claim.method}</strong><span>{claim.status==="pending"?(lang==="ar"?"بانتظار الاعتماد":"Pending verification"):claim.status==="verified"?(lang==="ar"?"معتمد":"Verified"):(lang==="ar"?"مرفوض":"Rejected")}</span></div>
          <div>{fmtDate(claim.payment_date)} · {claim.reference || claim.received_by || "—"}</div>
          {claim.review_note && <div>{claim.review_note}</div>}
          <div className="flex gap-2 flex-wrap">
            {claim.evidence_path && <button className="underline" onClick={()=>viewEvidence(claim.evidence_path!)}>{lang==="ar"?"فتح الإثبات":"View evidence"}</button>}
            {claim.status==="pending" && <><button disabled={reviewing} style={{color:C.success}} onClick={()=>reviewClaim(claim.id,true)}>{lang==="ar"?"اعتماد التحصيل":"Verify funds"}</button><button disabled={reviewing} style={{color:C.danger}} onClick={()=>reviewClaim(claim.id,false)}>{lang==="ar"?"رفض":"Reject"}</button></>}
          </div>
        </div>)}
      </div>
      {/* Payment history */}
      <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: C.muted }}>{t("finPaymentHistory", lang)}</p>
      {loading ? <LoadingState /> : payments.length === 0 ? (
        <EmptyState message={t("finNoPayments", lang)} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th lang={lang}>{t("finPaymentNumber", lang)}</Th>
              <Th lang={lang}>{t("finPaymentDate", lang)}</Th>
              <Th lang={lang}>{t("finPaymentAmount", lang)}</Th>
              <Th lang={lang}>{t("finPaymentMethod", lang)}</Th>
              <Th lang={lang}>{t("finPaymentRef", lang)}</Th>
              <Th lang={lang}>{t("finInstallmentSeq", lang)}</Th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const m = INVOICE_PAYMENT_METHODS.find((x) => x.key === p.method);
              const linkedInst = installments.find((i) => i.id === p.installment_id);
              return (
                <tr key={p.id}>
                  <Td><span className="font-mono text-xs" style={{ color: C.action }}>{p.payment_number}</span></Td>
                  <Td>{fmtDate(p.payment_date)}</Td>
                  <Td><span className="font-semibold tabular-nums" style={{ color: C.success }}>QAR {fmtQAR(p.amount)}</span></Td>
                  <Td>{m ? m[lang] : p.method}</Td>
                  <Td>{p.reference ?? "—"}</Td>
                  <Td>{linkedInst ? `#${linkedInst.installment_seq}` : "—"} <button className="underline text-xs" onClick={()=>setReceipt(p)}>{lang==="ar"?"سند قبض":"Receipt"}</button></Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {/* Add payment — only for issued/partially_paid invoices */}
      {outstanding > 0.01 && !["draft", "cancelled"].includes(invoice.status) && (
        adding ? (
          <div className="mt-4 rounded-lg p-4 space-y-3" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("finRecordPayment", lang)}</p>
            <Row2>
              <Field label={t("finPaymentDate", lang)}>
                <input type="date" style={inp} value={form.payment_date} onChange={(e) => setForm((f) => ({ ...f, payment_date: e.target.value }))} />
              </Field>
              <Field label={t("finPaymentAmount", lang)}>
                <input type="number" min="0" step="0.01" style={inp} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
              </Field>
            </Row2>
            <Row2>
              <Field label={t("finPaymentMethod", lang)}>
                <select style={{ ...inp, height: 36 }} value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>
                  {INVOICE_PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m[lang]}</option>)}
                </select>
              </Field>
              <Field label={t("finPaymentRef", lang)}>
                <input style={inp} value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
              </Field>
            </Row2>
            {pendingInstallments.length > 0 && (
              <Field label={t("finLinkInstallment", lang)}>
                <select style={{ ...inp, height: 36 }} value={form.installment_id} onChange={(e) => setForm((f) => ({ ...f, installment_id: e.target.value }))}>
                  <option value="">{t("finNoInstallment", lang)}</option>
                  {pendingInstallments.map((i) => (
                    <option key={i.id} value={i.id}>
                      #{i.installment_seq} — {fmtDate(i.due_date)} — QAR {fmtQAR(i.amount_due)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {form.method==="cash" && <Field label={lang==="ar"?"اسم مستلم النقدية":"Cash received by"}><input style={inp} value={receivedBy} onChange={e=>setReceivedBy(e.target.value)} /></Field>}
            <Field label={lang==="ar"?"إثبات الدفع (PDF / JPG / PNG)":"Payment evidence (PDF / JPG / PNG)"}><input type="file" accept="application/pdf,image/jpeg,image/png" disabled={!!uploadedPath || saving} onChange={e=>setEvidence(e.target.files?.[0] ?? null)} /></Field>
            <div className="flex justify-end gap-2">
              <button disabled={saving} onClick={() => { setEvidence(null);setUploadedPath(null);setReceivedBy("");setAdding(false); setPaymentIdemKey(crypto.randomUUID()); }} className="px-3 py-1.5 text-xs rounded border" style={{ borderColor: C.border, color: C.muted, background: C.surface }}>
                {t("cancel", lang)}
              </button>
              <button onClick={handleAddPayment} disabled={saving} className="px-3 py-1.5 text-xs font-semibold rounded flex items-center gap-1 disabled:opacity-60" style={{ background: C.action, color: "#fff" }}>
                {saving && <Loader2 size={11} className="animate-spin" />}
                {t("save", lang)}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <button onClick={() => { setPaymentIdemKey(crypto.randomUUID()); setAdding(true); }} className="px-3 py-1.5 text-xs font-semibold rounded flex items-center gap-1.5" style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}33` }}>
              <Plus size={13} />
              {t("finRecordPayment", lang)}
            </button>
          </div>
        )
      )}
      {receipt && <PaymentReceipt invoice={invoice} payment={receipt} claim={claims.find(c=>c.payment_id===receipt.id)} lang={lang} onClose={()=>setReceipt(null)} />}
    </Modal>
  );
}

function PaymentReceipt({invoice,payment,claim,lang,onClose}: {invoice:SalesInvoice;payment:SalesInvoicePayment;claim?:Database["public"]["Tables"]["invoice_payment_claims"]["Row"];lang:Lang;onClose:()=>void}) {
  const {profile,loading,error}=useCompanySettings();
  const ar=lang==="ar";
  return createPortal(<div id="cz-receipt-print" className="fixed inset-0 z-[100] bg-white overflow-auto p-8" dir={ar?"rtl":"ltr"}>
    <style>{`@media print { body > *:not(#cz-receipt-print) { display:none!important; } #cz-receipt-print {position:static!important;overflow:visible!important;} #cz-receipt-print .receipt-tools {display:none!important;} @page {size:A4;margin:15mm;} }`}</style>
    <div className="receipt-tools flex gap-3 mb-6"><button onClick={onClose}>{ar?"إغلاق":"Close"}</button><button disabled={loading || !!error || !profile?.legal_name_en || !profile?.legal_name_ar} onClick={()=>window.print()}>{ar?"طباعة / PDF":"Print / PDF"}</button></div>
    <div style={{maxWidth:720,margin:"0 auto",border:"1px solid #ddd",padding:32,color:"#1e2633"}}>
      <h1 style={{fontSize:26,color:"#0F4C75",fontWeight:700}}>CARZIX — {ar?"سند قبض":"Receipt Voucher"}</h1>
      <CompanyIdentity profile={profile} lang={lang} />
      {(error || !profile?.legal_name_en || !profile?.legal_name_ar) && <p>{ar?"استكمل بيانات الشركة قبل الطباعة":"Complete company settings before printing"}</p>}
      <hr style={{margin:"20px 0"}} />
      <p>{ar?"رقم السند":"Receipt No."}: {payment.payment_number}</p>
      <p>{ar?"رقم الفاتورة":"Invoice No."}: {invoice.invoice_number}</p>
      <p>{ar?"استلمنا من":"Received from"}: {invoice.company_name || invoice.customer_name}</p>
      <p>{ar?"تاريخ الدفع":"Payment date"}: {fmtDate(payment.payment_date)}</p>
      <p style={{fontSize:22,fontWeight:700,margin:"18px 0"}}>{payment.currency} {fmtQAR(payment.amount)}</p>
      <p>{ar?"طريقة الدفع":"Method"}: {payment.method}</p>
      {payment.reference && <p>{ar?"المرجع":"Reference"}: {payment.reference}</p>}
      {claim?.received_by && <p>{ar?"مستلم النقدية":"Cash received by"}: {claim.received_by}</p>}
      {claim?.reviewed_at && <p>{ar?"تاريخ الاعتماد":"Verified at"}: {fmtDate(claim.reviewed_at)}</p>}
      {!claim && <p>{ar?"سجل تحصيل سابق — بدون إثبات اعتماد إلكتروني":"Historical payment — no electronic verification record"}</p>}
      <p style={{marginTop:36}}>{ar?"التوقيع والختم":"Authorized signature and stamp"}: __________________</p>
    </div>
  </div>,document.body);
}

// ─── PayablesSection ──────────────────────────────────────────────────────────

function PayablesSection({ lang }: { lang: Lang }) {
  const [items, setItems] = useState<FactoryPayable[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modal, setModal] = useState<"add" | "edit" | null>(null);
  const [editing, setEditing] = useState<FactoryPayable | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<FactoryPayable | null>(null);
  const [fb, setFb] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const inp = inputStyle();

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("factory_payables").select("*").order("created_at", { ascending: false });
    setItems(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  function showFb(type: "success" | "error", text: string) {
    setFb({ type, text });
    setTimeout(() => setFb(null), 3500);
  }

  async function handleDelete(item: FactoryPayable) {
    if (!window.confirm(lang === "ar" ? "هل تريد حذف هذا المستحق؟" : "Delete this payable?")) return;
    const { error } = await supabase.from("factory_payables").delete().eq("id", item.id);
    if (error) { showFb("error", t("finPayableDeleteErr", lang)); return; }
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    showFb("success", t("finPayableDeleted", lang));
  }

  const filtered = items.filter((x) => {
    if (statusFilter !== "all" && x.status !== statusFilter) return false;
    if (search) {
      const n = search.toLowerCase();
      return [x.supplier_name, x.supplier_name_ar, x.invoice_ref].some((v) => (v ?? "").toLowerCase().includes(n));
    }
    return true;
  });

  const totalOwed = items.reduce((s, x) => s + x.total_amount, 0);
  const totalPaid = items.reduce((s, x) => s + x.amount_paid, 0);
  const outstanding = totalOwed - totalPaid;
  const unpaidCount = items.filter((x) => x.status === "unpaid" || x.status === "partially_paid").length;

  const payableFormFromItem = (item: FactoryPayable): PayableForm & { _id: string } => ({
    _id: item.id,
    supplier_name: item.supplier_name,
    supplier_name_ar: item.supplier_name_ar ?? "",
    invoice_ref: item.invoice_ref ?? "",
    invoice_date: item.invoice_date ?? todayStr(),
    due_date: item.due_date ?? "",
    total_amount: String(item.total_amount),
    category: item.category ?? "purchase",
    description: item.description ?? "",
    notes: item.notes ?? "",
    status: item.status,
  });

  return (
    <div className="space-y-4">
      <StatStrip stats={[
        { label: t("finTotalAmount", lang), value: `QAR ${fmtQAR(totalOwed)}`, accent: C.text },
        { label: t("finAmountPaid", lang),  value: `QAR ${fmtQAR(totalPaid)}`, accent: C.success },
        { label: t("finRemaining", lang),   value: `QAR ${fmtQAR(outstanding)}`, accent: outstanding > 0 ? C.danger : C.success },
        { label: lang === "ar" ? "مستحقات معلقة" : "Open Payables", value: unpaidCount, accent: unpaidCount > 0 ? C.warning : C.success },
      ]} />

      <Feedback msg={fb} />

      {/* Toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.mutedDim }} />
          <input
            style={{ ...inp, paddingLeft: 30 }}
            placeholder={lang === "ar" ? "بحث بالمورد…" : "Search supplier…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          style={{ ...inp, width: "auto", minWidth: 130 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">{lang === "ar" ? "جميع الحالات" : "All Statuses"}</option>
          {Object.entries(PAYABLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v[lang]}</option>)}
        </select>
        <button
          onClick={() => { setEditing(null); setModal("add"); }}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          style={{ background: C.action, color: "#fff" }}
        >
          <Plus size={13} />
          {t("finAddPayable", lang)}
        </button>
      </div>

      {/* Table */}
      {loading ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState message={items.length === 0 ? t("finNoPayables", lang) : (lang === "ar" ? "لا توجد نتائج." : "No results.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th lang={lang}>{t("finSupplierName", lang)}</Th>
              <Th lang={lang}>{t("finInvoiceRef", lang)}</Th>
              <Th lang={lang}>{t("finTotalAmount", lang)}</Th>
              <Th lang={lang}>{t("finAmountPaid", lang)}</Th>
              <Th lang={lang}>{t("finRemaining", lang)}</Th>
              <Th lang={lang}>{t("finDueDate", lang)}</Th>
              <Th lang={lang}>{lang === "ar" ? "الحالة" : "Status"}</Th>
              <Th lang={lang}>{t("actions", lang)}</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => {
              const cfg = PAYABLE_STATUS[item.status] ?? PAYABLE_STATUS.unpaid;
              const rem = item.total_amount - item.amount_paid;
              return (
                <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                  <Td>
                    <span className="font-medium" style={{ color: C.text }}>{item.supplier_name}</span>
                    {item.supplier_name_ar && (
                      <div className="text-[11px]" style={{ color: C.mutedDim }}>{item.supplier_name_ar}</div>
                    )}
                  </Td>
                  <Td>{item.invoice_ref ?? "—"}</Td>
                  <Td><span className="tabular-nums">QAR {fmtQAR(item.total_amount)}</span></Td>
                  <Td><span className="tabular-nums" style={{ color: C.success }}>QAR {fmtQAR(item.amount_paid)}</span></Td>
                  <Td><span className="tabular-nums font-semibold" style={{ color: rem > 0 ? C.danger : C.success }}>QAR {fmtQAR(rem)}</span></Td>
                  <Td>{fmtDate(item.due_date)}</Td>
                  <Td><StatusBadge color={cfg.color} bg={cfg.bg} label={cfg[lang]} /></Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <button
                        title={t("finPaymentHistory", lang)}
                        onClick={() => setPaymentTarget(item)}
                        className="p-1 rounded hover:bg-gray-100 transition-colors"
                      >
                        <History size={14} style={{ color: C.info }} />
                      </button>
                      <button
                        title={t("edit", lang)}
                        onClick={() => { setEditing(item); setModal("edit"); }}
                        className="p-1 rounded hover:bg-gray-100 transition-colors"
                      >
                        <Pencil size={13} style={{ color: C.muted }} />
                      </button>
                      <button
                        title={t("delete", lang)}
                        onClick={() => handleDelete(item)}
                        className="p-1 rounded hover:bg-red-50 transition-colors"
                      >
                        <Trash2 size={13} style={{ color: C.danger }} />
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {/* Modals */}
      {(modal === "add" || modal === "edit") && (
        <PayableModal
          lang={lang}
          initial={editing ? (payableFormFromItem(editing) as unknown as PayableForm) : null}
          onSave={() => {
            setModal(null);
            showFb("success", t("finPayableSaved", lang));
            load();
          }}
          onClose={() => setModal(null)}
        />
      )}
      {paymentTarget && (
        <PaymentHistoryModal
          lang={lang}
          payable={paymentTarget}
          onClose={() => setPaymentTarget(null)}
          onUpdated={() => load()}
        />
      )}
    </div>
  );
}

// ─── ExpenseModal ─────────────────────────────────────────────────────────────

interface ExpenseForm {
  expense_date: string;
  category: string;
  description: string;
  amount: string;
  method: string;
  reference: string;
  notes: string;
}

const EMPTY_EXPENSE: ExpenseForm = {
  expense_date: todayStr(), category: "other", description: "",
  amount: "", method: "bank", reference: "", notes: "",
};

function ExpenseModal({
  lang, initial, editId, onSave, onClose,
}: {
  lang: Lang;
  initial: ExpenseForm | null;
  editId: string | null;
  onSave: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<ExpenseForm>(initial ?? { ...EMPTY_EXPENSE });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inp = inputStyle();

  function set(k: keyof ExpenseForm, v: string) { setForm((f) => ({ ...f, [k]: v })); }

  async function handleSave() {
    if (!form.description.trim()) { setErr(lang === "ar" ? "الوصف مطلوب." : "Description is required."); return; }
    const amt = parseFloat(form.amount);
    if (isNaN(amt) || amt <= 0) { setErr(lang === "ar" ? "المبلغ غير صحيح." : "Invalid amount."); return; }
    setSaving(true); setErr(null);
    const payload = {
      expense_date: form.expense_date,
      category: form.category,
      description: form.description.trim(),
      amount: amt,
      method: form.method || null,
      reference: form.reference.trim() || null,
      notes: form.notes.trim() || null,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let error: any;
    if (editId) {
      ({ error } = await supabase.from("expenses").update(payload).eq("id", editId));
    } else {
      ({ error } = await supabase.from("expenses").insert(payload));
    }
    setSaving(false);
    if (error) { setErr(t("finExpenseSaveErr", lang)); return; }
    onSave();
  }

  return (
    <Modal title={editId ? t("finEditExpense", lang) : t("finNewExpense", lang)} onClose={onClose}>
      <div className="space-y-3">
        {err && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</div>}
        <Row2>
          <Field label={lang === "ar" ? "التاريخ" : "Date"}>
            <input type="date" style={inp} value={form.expense_date} onChange={(e) => set("expense_date", e.target.value)} />
          </Field>
          <Field label={t("category", lang)}>
            <select style={{ ...inp, height: 36 }} value={form.category} onChange={(e) => set("category", e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c[lang]}</option>)}
            </select>
          </Field>
        </Row2>
        <Field label={t("description", lang)}>
          <input style={inp} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Row2>
          <Field label={t("finPaymentAmount", lang)}>
            <input type="number" min="0" step="0.01" style={inp} value={form.amount} onChange={(e) => set("amount", e.target.value)} />
          </Field>
          <Field label={t("finPaymentMethod", lang)}>
            <select style={{ ...inp, height: 36 }} value={form.method} onChange={(e) => set("method", e.target.value)}>
              {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m[lang]}</option>)}
            </select>
          </Field>
        </Row2>
        <Row2>
          <Field label={t("finPaymentRef", lang)}>
            <input style={inp} value={form.reference} onChange={(e) => set("reference", e.target.value)} />
          </Field>
          <Field label={t("notes", lang)}>
            <input style={inp} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </Row2>
        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg border transition-colors"
            style={{ borderColor: C.border, color: C.muted, background: C.surface }}
          >
            {t("cancel", lang)}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold rounded-lg flex items-center gap-1.5 disabled:opacity-60"
            style={{ background: C.action, color: "#fff" }}
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            {t("finSaveExpense", lang)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── ExpensesSection ──────────────────────────────────────────────────────────

function ExpensesSection({ lang }: { lang: Lang }) {
  const [items, setItems] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Expense | null>(null);
  const [fb, setFb] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const inp = inputStyle();

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("expenses").select("*").order("expense_date", { ascending: false });
    setItems(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  function showFb(type: "success" | "error", text: string) {
    setFb({ type, text });
    setTimeout(() => setFb(null), 3500);
  }

  async function handleDelete(item: Expense) {
    if (!window.confirm(lang === "ar" ? "هل تريد حذف هذا المصروف؟" : "Delete this expense?")) return;
    const { error } = await supabase.from("expenses").delete().eq("id", item.id);
    if (error) { showFb("error", t("finExpenseDeleteErr", lang)); return; }
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    showFb("success", t("finExpenseDeleted", lang));
  }

  function handleExport() {
    const rows = filtered.map((x) => {
      const cat = EXPENSE_CATEGORIES.find((c) => c.key === x.category);
      const mth = PAYMENT_METHODS.find((m) => m.key === x.method);
      return {
        Date: x.expense_date,
        Category: cat ? cat[lang] : x.category,
        Description: x.description,
        "Amount (QAR)": x.amount,
        Method: mth ? mth[lang] : (x.method ?? ""),
        Reference: x.reference ?? "",
        Notes: x.notes ?? "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Expenses");
    XLSX.writeFile(wb, `carzix-expenses-${todayStr()}.xlsx`);
  }

  const filtered = items.filter((x) => {
    if (catFilter !== "all" && x.category !== catFilter) return false;
    if (search) {
      const n = search.toLowerCase();
      return [x.description, x.category].some((v) => (v ?? "").toLowerCase().includes(n));
    }
    return true;
  });

  const total = items.reduce((s, x) => s + x.amount, 0);
  const thisMonth = items.filter((x) => x.expense_date.startsWith(new Date().toISOString().slice(0, 7))).reduce((s, x) => s + x.amount, 0);

  return (
    <div className="space-y-4">
      <StatStrip stats={[
        { label: lang === "ar" ? "إجمالي المصروفات" : "Total Expenses", value: `QAR ${fmtQAR(total)}`, accent: C.danger },
        { label: lang === "ar" ? "هذا الشهر" : "This Month", value: `QAR ${fmtQAR(thisMonth)}`, accent: C.warning },
        { label: lang === "ar" ? "عدد الإدخالات" : "Entries", value: items.length },
      ]} />

      <Feedback msg={fb} />

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.mutedDim }} />
          <input
            style={{ ...inp, paddingLeft: 30 }}
            placeholder={lang === "ar" ? "بحث في المصروفات…" : "Search expenses…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          style={{ ...inp, width: "auto", minWidth: 130 }}
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
        >
          <option value="all">{t("finAllCategories", lang)}</option>
          {EXPENSE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c[lang]}</option>)}
        </select>
        <button
          onClick={handleExport}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5"
          style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
        >
          <Download size={13} />
          {t("finExportExcel", lang)}
        </button>
        <button
          onClick={() => { setEditTarget(null); setShowModal(true); }}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          style={{ background: C.action, color: "#fff" }}
        >
          <Plus size={13} />
          {t("finAddExpense", lang)}
        </button>
      </div>

      {loading ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState message={items.length === 0 ? t("finNoExpenses", lang) : (lang === "ar" ? "لا توجد نتائج." : "No results.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th lang={lang}>{lang === "ar" ? "التاريخ" : "Date"}</Th>
              <Th lang={lang}>{t("category", lang)}</Th>
              <Th lang={lang}>{t("description", lang)}</Th>
              <Th lang={lang}>{t("finPaymentAmount", lang)}</Th>
              <Th lang={lang}>{t("finPaymentMethod", lang)}</Th>
              <Th lang={lang}>{t("actions", lang)}</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => {
              const cat = EXPENSE_CATEGORIES.find((c) => c.key === item.category);
              const mth = PAYMENT_METHODS.find((m) => m.key === item.method);
              return (
                <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                  <Td>{fmtDate(item.expense_date)}</Td>
                  <Td>
                    <span
                      className="px-2 py-0.5 rounded text-[11px] font-semibold"
                      style={{ background: C.actionDim, color: C.action }}
                    >
                      {cat ? cat[lang] : item.category}
                    </span>
                  </Td>
                  <Td><span style={{ color: C.text }}>{item.description}</span></Td>
                  <Td><span className="tabular-nums font-semibold" style={{ color: C.danger }}>QAR {fmtQAR(item.amount)}</span></Td>
                  <Td>{mth ? mth[lang] : (item.method ?? "—")}</Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <button onClick={() => { setEditTarget(item); setShowModal(true); }} className="p-1 rounded hover:bg-gray-100 transition-colors">
                        <Pencil size={13} style={{ color: C.muted }} />
                      </button>
                      <button onClick={() => handleDelete(item)} className="p-1 rounded hover:bg-red-50 transition-colors">
                        <Trash2 size={13} style={{ color: C.danger }} />
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {showModal && (
        <ExpenseModal
          lang={lang}
          initial={editTarget ? {
            expense_date: editTarget.expense_date,
            category: editTarget.category,
            description: editTarget.description,
            amount: String(editTarget.amount),
            method: editTarget.method ?? "bank",
            reference: editTarget.reference ?? "",
            notes: editTarget.notes ?? "",
          } : null}
          editId={editTarget?.id ?? null}
          onSave={() => {
            setShowModal(false);
            showFb("success", t("finExpenseSaved", lang));
            load();
          }}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}

// ─── InvoicePrintModal ────────────────────────────────────────────────────────

function InvoicePrintModal({
  invoice, items, lang, onClose,
}: {
  invoice: SalesInvoice;
  items: SalesInvoiceItem[];
  lang: Lang;
  onClose: () => void;
}) {
  const printRef = useRef<HTMLDivElement>(null);
  const isAr = invoice.language === "ar";
  const {profile} = useCompanySettings();
  const thumbnail = useProductThumbnails(items);

  function doPrint() {
    window.print();
  }

  const printContent = (
    <div className="__cz-print" ref={printRef}>
      <style>{`
        @media print {
          body > *:not(.__cz-print) { display: none !important; }
          .__cz-print { display: block !important; position: static !important; }
          .no-print { display: none !important; }
        }
        .__cz-print {
          font-family: 'Segoe UI', Arial, sans-serif;
          color: #1e2633;
          max-width: 800px;
          margin: 0 auto;
          padding: 32px;
          direction: ${isAr ? "rtl" : "ltr"};
        }
        .__cz-print h1 { font-size: 22px; font-weight: 700; margin-bottom: 4px; }
        .__cz-print table { width: 100%; border-collapse: collapse; margin-top: 16px; }
        .__cz-print th { background: #f9fafb; border: 1px solid #e6e7eb; padding: 8px 12px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.3px; color: #7e8896; }
        .__cz-print td { border: 1px solid #e6e7eb; padding: 8px 12px; font-size: 13px; }
        .__cz-print .inv-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #0F4C75; padding-bottom: 16px; }
        .__cz-print .inv-meta { font-size: 12px; color: #626d7d; line-height: 1.8; }
        .__cz-print .inv-totals { margin-top: 12px; text-align: ${isAr ? "left" : "right"}; }
        .__cz-print .inv-totals td { border: none; padding: 3px 8px; }
        .__cz-print .inv-totals .total-row td { font-weight: 700; font-size: 15px; border-top: 2px solid #0F4C75; color: #0F4C75; }
      `}</style>

      <div className="inv-header">
        <div>
          <h1 style={{ color: "#0F4C75" }}>CARZIX</h1>
          <div className="inv-meta">
            <CompanyIdentity profile={profile} lang={isAr ? "ar" : "en"} />
            {isAr ? "فاتورة مبيعات" : "Sales Invoice"}<br />
            {isAr ? "رقم الفاتورة:" : "Invoice #:"} <strong>{invoice.invoice_number}</strong>
          </div>
        </div>
        <div className="inv-meta" style={{ textAlign: isAr ? "left" : "right" }}>
          <strong style={{ fontSize: 14 }}>{invoice.customer_name}</strong><br />
          {invoice.company_name && <>{invoice.company_name}<br /></>}
          {invoice.city && <>{invoice.city}<br /></>}
          {invoice.phone && <>{invoice.phone}<br /></>}
          {invoice.email && <>{invoice.email}<br /></>}
        </div>
      </div>

      <div className="inv-meta" style={{ marginBottom: 16 }}>
        {isAr ? "تاريخ الفاتورة:" : "Invoice Date:"} {fmtDate(invoice.invoice_date)}
        {invoice.due_date && <> &nbsp;|&nbsp; {isAr ? "تاريخ الاستحقاق:" : "Due Date:"} {fmtDate(invoice.due_date)}</>}
      </div>

      <table>
        <thead>
          <tr>
            <th>{isAr ? "المنتج" : "Product"}</th>
            <th>{isAr ? "الكمية" : "Qty"}</th>
            <th>{isAr ? "الوحدة" : "Unit"}</th>
            <th>{isAr ? "سعر الوحدة" : "Unit Price"}</th>
            <th>{isAr ? "خصم %" : "Disc%"}</th>
            <th>{isAr ? "الإجمالي" : "Total"}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <ProductThumbnail src={thumbnail(item)} />{isAr ? (item.product_name_ar || item.product_name) : item.product_name}
                {item.description && <div style={{ fontSize: 11, color: "#626d7d" }}>{item.description}</div>}
              </td>
              <td style={{ textAlign: "center" }}>{item.quantity}</td>
              <td style={{ textAlign: "center" }}>{item.unit ?? "—"}</td>
              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtQAR(item.unit_price)}</td>
              <td style={{ textAlign: "center" }}>{item.discount_percent > 0 ? `${item.discount_percent}%` : "—"}</td>
              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{fmtQAR(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
        <tbody className="inv-totals">
          {invoice.discount_amount > 0 && (
            <>
              <tr><td colSpan={5} style={{ textAlign: isAr ? "left" : "right" }}>{isAr ? "المجموع الفرعي:" : "Subtotal:"}</td><td style={{ textAlign: "right" }}>{fmtQAR(invoice.subtotal)}</td></tr>
              <tr><td colSpan={5} style={{ textAlign: isAr ? "left" : "right" }}>{isAr ? "الخصم:" : "Discount:"}</td><td style={{ textAlign: "right" }}>({fmtQAR(invoice.discount_amount)})</td></tr>
            </>
          )}
          <tr className="total-row"><td colSpan={5} style={{ textAlign: isAr ? "left" : "right" }}>{isAr ? "الإجمالي (QAR):" : "Total (QAR):"}</td><td style={{ textAlign: "right" }}>QAR {fmtQAR(invoice.total_amount)}</td></tr>
          <tr><td colSpan={5}>{isAr ? "المبلغ المحصل" : "Collected"}</td><td>{invoice.currency} {fmtQAR(invoice.amount_paid)}</td></tr>
          <tr><td colSpan={5}>{isAr ? "المبلغ المتبقي" : "Outstanding"}</td><td>{invoice.currency} {fmtQAR(invoice.total_amount-invoice.amount_paid)}</td></tr>
        </tbody>
      </table>

      {(invoice.payment_terms || invoice.delivery_terms || invoice.notes) && (
        <div className="inv-meta" style={{ marginTop: 24 }}>
          {invoice.payment_terms && <div>{isAr ? "شروط الدفع:" : "Payment Terms:"} {invoice.payment_terms}</div>}
          {invoice.delivery_terms && <div>{isAr ? "شروط التسليم:" : "Delivery Terms:"} {invoice.delivery_terms}</div>}
          {invoice.notes && <div>{isAr ? "ملاحظات:" : "Notes:"} {invoice.notes}</div>}
        </div>
      )}
    </div>
  );

  return (
    <>
      {createPortal(printContent, document.body)}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.45)" }}>
        <div className="bg-white rounded-xl w-full overflow-hidden" style={{ maxWidth: 860, maxHeight: "90vh", boxShadow: "0 8px 32px rgba(0,0,0,0.22)" }}>
          <div className="flex items-center justify-between px-5 py-3.5 no-print" style={{ borderBottom: `1px solid ${C.border}` }}>
            <span className="text-sm font-semibold" style={{ color: C.text }}>
              {t("finPrintInvoice", lang)} — {invoice.invoice_number}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={doPrint}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5"
                style={{ background: C.action, color: "#fff" }}
              >
                <Printer size={13} />
                {t("finPrintInvoice", lang)}
              </button>
              <button onClick={onClose} className="p-1 rounded hover:bg-gray-100">
                <X size={15} style={{ color: C.mutedDim }} />
              </button>
            </div>
          </div>
          <div className="overflow-y-auto p-6 no-print" style={{ maxHeight: "calc(90vh - 56px)" }}>
            {/* Preview */}
            <div style={{ fontFamily: "'Segoe UI', Arial, sans-serif", color: "#1e2633", direction: isAr ? "rtl" : "ltr" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, borderBottom: "2px solid #0F4C75", paddingBottom: 16 }}>
                <div>
                  <h1 style={{ fontSize: 22, fontWeight: 700, color: "#0F4C75", marginBottom: 4 }}>CARZIX</h1>
                  <div style={{ fontSize: 12, color: "#626d7d", lineHeight: 1.8 }}>
                    <CompanyIdentity profile={profile} lang={isAr ? "ar" : "en"} />
            {isAr ? "فاتورة مبيعات" : "Sales Invoice"}<br />
                    {isAr ? "رقم الفاتورة:" : "Invoice #:"} <strong>{invoice.invoice_number}</strong>
                  </div>
                </div>
                <div style={{ textAlign: isAr ? "left" : "right", fontSize: 12, color: "#626d7d", lineHeight: 1.8 }}>
                  <strong style={{ fontSize: 14 }}>{invoice.customer_name}</strong><br />
                  {invoice.company_name && <>{invoice.company_name}<br /></>}
                  {invoice.city && <>{invoice.city}<br /></>}
                  {invoice.phone && <>{invoice.phone}<br /></>}
                  {invoice.email && <>{invoice.email}<br /></>}
                </div>
              </div>
              <div style={{ fontSize: 12, color: "#626d7d", marginBottom: 16 }}>
                {isAr ? "تاريخ الفاتورة:" : "Date:"} {fmtDate(invoice.invoice_date)}
                {invoice.due_date && <> &nbsp;|&nbsp; {isAr ? "الاستحقاق:" : "Due:"} {fmtDate(invoice.due_date)}</>}
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {[isAr ? "المنتج" : "Product", isAr ? "الكمية" : "Qty", isAr ? "الوحدة" : "Unit", isAr ? "سعر الوحدة" : "Unit Price", isAr ? "خصم %" : "Disc%", isAr ? "الإجمالي" : "Total"].map((h) => (
                      <th key={h} style={{ background: "#f9fafb", border: "1px solid #e6e7eb", padding: "8px 12px", fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "#7e8896" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td style={{ border: "1px solid #e6e7eb", padding: "8px 12px", fontSize: 13 }}>
                        <ProductThumbnail src={thumbnail(item)} />{isAr ? (item.product_name_ar || item.product_name) : item.product_name}
                        {item.description && <div style={{ fontSize: 11, color: "#626d7d" }}>{item.description}</div>}
                      </td>
                      <td style={{ border: "1px solid #e6e7eb", padding: "8px 12px", textAlign: "center", fontSize: 13 }}>{item.quantity}</td>
                      <td style={{ border: "1px solid #e6e7eb", padding: "8px 12px", textAlign: "center", fontSize: 13 }}>{item.unit ?? "—"}</td>
                      <td style={{ border: "1px solid #e6e7eb", padding: "8px 12px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{fmtQAR(item.unit_price)}</td>
                      <td style={{ border: "1px solid #e6e7eb", padding: "8px 12px", textAlign: "center", fontSize: 13 }}>{item.discount_percent > 0 ? `${item.discount_percent}%` : "—"}</td>
                      <td style={{ border: "1px solid #e6e7eb", padding: "8px 12px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{fmtQAR(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: isAr ? "left" : "right", marginTop: 12 }}>
                {invoice.discount_amount > 0 && (
                  <>
                    <div style={{ fontSize: 13, color: "#626d7d" }}>{isAr ? "المجموع الفرعي: " : "Subtotal: "}QAR {fmtQAR(invoice.subtotal)}</div>
                    <div style={{ fontSize: 13, color: "#626d7d" }}>{isAr ? "الخصم: " : "Discount: "}({fmtQAR(invoice.discount_amount)})</div>
                  </>
                )}
                <div style={{ fontSize: 16, fontWeight: 700, color: "#0F4C75", borderTop: "2px solid #0F4C75", paddingTop: 6, marginTop: 6 }}>
                  {isAr ? "الإجمالي (QAR): " : "Total (QAR): "}QAR {fmtQAR(invoice.total_amount)}
                </div>
              </div>
              <div style={{fontSize:13,marginTop:8}}>{isAr ? "المبلغ المحصل" : "Collected"}: {invoice.currency} {fmtQAR(invoice.amount_paid)} · {isAr ? "المبلغ المتبقي" : "Outstanding"}: {invoice.currency} {fmtQAR(invoice.total_amount-invoice.amount_paid)}</div>
              {(invoice.payment_terms || invoice.delivery_terms || invoice.notes) && (
                <div style={{ marginTop: 24, fontSize: 12, color: "#626d7d" }}>
                  {invoice.payment_terms && <div>{isAr ? "شروط الدفع:" : "Payment Terms:"} {invoice.payment_terms}</div>}
                  {invoice.delivery_terms && <div>{isAr ? "شروط التسليم:" : "Delivery Terms:"} {invoice.delivery_terms}</div>}
                  {invoice.notes && <div>{isAr ? "ملاحظات:" : "Notes:"} {invoice.notes}</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── InvoiceFormView ──────────────────────────────────────────────────────────

let lineKey = 0;
function newLine(): InvoiceLine {
  return { _k: ++lineKey, inventory_id: null, product_name: "", product_name_ar: "", description: "", quantity: "1", unit: "", unit_price: "", discount_percent: "0" };
}

interface InvoiceFormProps {
  lang: Lang;
  editInvoice: SalesInvoice | null;
  editItems: SalesInvoiceItem[];
  onSave: () => void;
  onCancel: () => void;
}

function InvoiceFormView({ lang, editInvoice, editItems, onSave, onCancel }: InvoiceFormProps) {
  const [invoiceNumber, setInvoiceNumber] = useState(editInvoice?.invoice_number ?? "");
  const [invoiceDate, setInvoiceDate] = useState(editInvoice?.invoice_date ?? todayStr());
  const [dueDate, setDueDate] = useState(editInvoice?.due_date ?? "");
  const [customerName, setCustomerName] = useState(editInvoice?.customer_name ?? "");
  const [companyName, setCompanyName] = useState(editInvoice?.company_name ?? "");
  const [email, setEmail] = useState(editInvoice?.email ?? "");
  const [phone, setPhone] = useState(editInvoice?.phone ?? "");
  const [city, setCity] = useState(editInvoice?.city ?? "");
  const [invLang, setInvLang] = useState(editInvoice?.language ?? "ar");
  const [status, setStatus] = useState(editInvoice?.status ?? "draft");
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paymentTerms, setPaymentTerms] = useState(editInvoice?.payment_terms ?? "");
  const [deliveryTerms, setDeliveryTerms] = useState(editInvoice?.delivery_terms ?? "");
  const [invNotes, setInvNotes] = useState(editInvoice?.notes ?? "");
  const [lines, setLines] = useState<InvoiceLine[]>(() =>
    editItems.length > 0
      ? editItems.map((item) => ({
          _k: ++lineKey,
          inventory_id: item.inventory_id ?? null,
          product_name: item.product_name,
          product_name_ar: item.product_name_ar ?? "",
          description: item.description ?? "",
          quantity: String(item.quantity),
          unit: item.unit ?? "",
          unit_price: String(item.unit_price),
          discount_percent: String(item.discount_percent),
        }))
      : [newLine()]
  );
  const [invItems, setInvItems] = useState<InvPickerItem[]>([]);
  const [pickerSearch, setPickerSearch] = useState<Record<number, string>>({});
  const [generatingNum, setGeneratingNum] = useState(!editInvoice);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fb, setFb] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const inp = inputStyle();

  // Lock line editing once stock has been deducted (rule 4)
  const itemsLocked = editInvoice?.stock_deducted === true;

  useEffect(() => {
    if (!editInvoice) {
      generateInvoiceNumber().then((num) => {
        setInvoiceNumber(num);
        setGeneratingNum(false);
      });
    }
    // Load inventory items for the picker — two-step to avoid FK type issues
    (async () => {
      const { data: invData } = await supabase
        .from("inventory")
        .select("id, product_name, product_name_ar, sku, unit, quantity_in_stock, is_active, price_list_id")
        .eq("is_active", true)
        .order("product_name");

      const rows = invData ?? [];
      const plIds = [...new Set(rows.map((r) => r.price_list_id).filter(Boolean))] as string[];

      let priceMap: Record<string, number | null> = {};
      if (plIds.length > 0) {
        const { data: plData } = await supabase
          .from("price_list")
          .select("id, selling_price")
          .in("id", plIds);
        for (const p of plData ?? []) priceMap[p.id] = p.selling_price;
      }

      setInvItems(rows.map((r) => ({
        ...r,
        price_list: r.price_list_id ? { selling_price: priceMap[r.price_list_id] ?? null } : null,
      })));
    })();
  }, [editInvoice]);

  function updateLine(k: number, field: keyof InvoiceLine, val: string) {
    if (itemsLocked) return;
    setLines((prev) => prev.map((l) => l._k === k ? { ...l, [field]: val } : l));
  }

  function removeLine(k: number) {
    if (itemsLocked) return;
    setLines((prev) => prev.filter((l) => l._k !== k));
  }

  function pickInventoryItem(lineK: number, item: InvPickerItem) {
    if (itemsLocked) return;
    setLines((prev) => prev.map((l) => l._k === lineK ? {
      ...l,
      inventory_id: item.id,
      product_name: item.product_name,
      product_name_ar: item.product_name_ar ?? "",
      unit: item.unit ?? "",
      unit_price: item.price_list?.selling_price != null ? String(item.price_list.selling_price) : "",
    } : l));
    setPickerSearch((prev) => ({ ...prev, [lineK]: "" }));
  }

  function clearInventoryLink(lineK: number) {
    if (itemsLocked) return;
    setLines((prev) => prev.map((l) => l._k === lineK ? { ...l, inventory_id: null } : l));
  }

  const subtotal = lines.reduce((s, l) => s + calcLine(l).lineTotal, 0);
  const discountAmount = lines.reduce((s, l) => s + calcLine(l).discAmt, 0);
  const totalAmount = subtotal;

  async function handleSave() {
    if (!customerName.trim()) { setErr(lang === "ar" ? "اسم العميل مطلوب." : "Customer name is required."); return; }
    if (lines.length === 0 || lines.every((l) => !l.product_name.trim())) {
      setErr(lang === "ar" ? "أضف بنداً واحداً على الأقل." : "Add at least one item."); return;
    }
    setSaving(true); setErr(null);

    const wasDeducted = editInvoice?.stock_deducted ?? false;
    const wasReturned = editInvoice?.stock_returned ?? false;
    const willIssue = status === "issued";
    const willCancel = status === "cancelled";
    const validLines = lines.filter((l) => l.product_name.trim());
    const linkedLines = validLines.filter((l) => l.inventory_id);

    // ── Rule 2: Issuing for the first time — validate + deduct ──────────────
    if (willIssue && !wasDeducted && linkedLines.length > 0) {
      // Fetch current stock for all linked items in one query
      const linkedIds = [...new Set(linkedLines.map((l) => l.inventory_id as string))];
      const { data: stockRows } = await supabase
        .from("inventory")
        .select("id, product_name, quantity_in_stock")
        .in("id", linkedIds);

      const stockMap: Record<string, { name: string; qty: number }> = {};
      (stockRows ?? []).forEach((r) => { stockMap[r.id] = { name: r.product_name, qty: r.quantity_in_stock }; });

      // Aggregate requested qty per inventory_id (in case same item is on multiple lines)
      const requestedMap: Record<string, number> = {};
      linkedLines.forEach((l) => {
        const qty = parseFloat(l.quantity) || 0;
        requestedMap[l.inventory_id!] = (requestedMap[l.inventory_id!] ?? 0) + qty;
      });

      for (const [invId, reqQty] of Object.entries(requestedMap)) {
        const stock = stockMap[invId];
        if (!stock || stock.qty < reqQty) {
          const name = stock?.name ?? invId;
          const avail = stock?.qty ?? 0;
          setSaving(false);
          setErr(
            lang === "ar"
              ? `المخزون غير كافٍ للمنتج "${name}". متوفر: ${avail}، مطلوب: ${reqQty}`
              : `${t("finStockInsufficient", lang)}: "${name}". Available: ${avail}, Requested: ${reqQty}`
          );
          return;
        }
      }

      // All checks passed — perform deductions
      for (const [invId, reqQty] of Object.entries(requestedMap)) {
        const current = stockMap[invId]?.qty ?? 0;
        await supabase
          .from("inventory")
          .update({ quantity_in_stock: current - reqQty })
          .eq("id", invId);
      }
    }

    // ── Rule 3: Cancelling — return stock once ──────────────────────────────
    if (willCancel && wasDeducted && !wasReturned && editInvoice) {
      // Use the saved items from DB (editItems) to know exactly what was deducted
      const returnLines = editItems.filter((i) => i.inventory_id);
      const returnMap: Record<string, number> = {};
      returnLines.forEach((i) => {
        returnMap[i.inventory_id!] = (returnMap[i.inventory_id!] ?? 0) + i.quantity;
      });
      for (const [invId, retQty] of Object.entries(returnMap)) {
        const { data: cur } = await supabase.from("inventory").select("quantity_in_stock").eq("id", invId).single();
        if (cur) {
          await supabase.from("inventory").update({ quantity_in_stock: cur.quantity_in_stock + retQty }).eq("id", invId);
        }
      }
    }

    // ── Determine updated flags ─────────────────────────────────────────────
    const newDeducted = wasDeducted || (willIssue && linkedLines.length > 0);
    const newReturned = wasReturned || (willCancel && wasDeducted && !wasReturned && editItems.some((i) => i.inventory_id));

    const headerPayload = {
      invoice_number: invoiceNumber,
      invoice_date: invoiceDate,
      due_date: dueDate || null,
      customer_name: customerName.trim(),
      company_name: companyName.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      city: city.trim() || null,
      language: invLang,
      status,
      currency: "QAR",
      subtotal: parseFloat(subtotal.toFixed(2)),
      discount_amount: parseFloat(discountAmount.toFixed(2)),
      total_amount: parseFloat(totalAmount.toFixed(2)),
      payment_terms: paymentTerms.trim() || null,
      delivery_terms: deliveryTerms.trim() || null,
      notes: invNotes.trim() || null,
      stock_deducted: newDeducted,
      stock_returned: newReturned,
    };

    let invoiceId = editInvoice?.id ?? "";
    if (editInvoice) {
      const { error } = await supabase.from("sales_invoices").update(headerPayload).eq("id", editInvoice.id);
      if (error) { setSaving(false); setErr(t("finInvoiceSaveErr", lang)); return; }
      // Only re-write items if they are not locked (rule 4)
      if (!itemsLocked) {
        await supabase.from("sales_invoice_items").delete().eq("invoice_id", editInvoice.id);
      }
    } else {
      const { data, error } = await supabase.from("sales_invoices").insert({ ...headerPayload, amount_paid: 0 }).select("id").single();
      if (error || !data) { setSaving(false); setErr(t("finInvoiceSaveErr", lang)); return; }
      invoiceId = data.id;
    }

    if (!itemsLocked) {
      const itemsPayload = validLines.map((l) => {
        const { discAmt, lineTotal } = calcLine(l);
        return {
          invoice_id: invoiceId,
          inventory_id: l.inventory_id ?? null,
          product_name: l.product_name.trim(),
          product_name_ar: l.product_name_ar.trim() || null,
          description: l.description.trim() || null,
          quantity: parseFloat(l.quantity) || 1,
          unit: l.unit.trim() || null,
          unit_price: parseFloat(l.unit_price) || 0,
          discount_percent: parseFloat(l.discount_percent) || 0,
          discount_amount: discAmt,
          line_total: lineTotal,
        };
      });
      if (itemsPayload.length > 0) {
        const { error: itemsErr } = await supabase.from("sales_invoice_items").insert(itemsPayload);
        if (itemsErr) { setSaving(false); setErr(t("finInvoiceSaveErr", lang)); return; }
      }
    }

    setSaving(false);
    setFb({ type: "success", text: t("finInvoiceSaved", lang) });
    setTimeout(() => onSave(), 1200);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={onCancel}
          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors"
          style={{ borderColor: C.border, color: C.muted, background: C.surface }}
        >
          <ChevronLeft size={13} />
          {t("backToQuotations", lang)}
        </button>
        <h2 className="text-base font-semibold" style={{ color: C.text }}>
          {editInvoice ? t("finEditInvoice", lang) : t("finNewInvoice", lang)}
          {invoiceNumber && <span className="ml-2 text-sm font-normal" style={{ color: C.mutedDim }}>#{invoiceNumber}</span>}
        </h2>
        {editInvoice?.stock_deducted && (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold" style={{ background: C.success + "18", color: C.success }}>
            {t("finStockDeducted", lang)}
          </span>
        )}
        {editInvoice?.stock_returned && (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold" style={{ background: C.warning + "18", color: C.warning }}>
            {t("finStockReturned", lang)}
          </span>
        )}
      </div>

      <Feedback msg={fb} />
      {err && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</div>}

      {/* Header info */}
      <div className="rounded-xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("customerDetails", lang)}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={lang === "ar" ? "رقم الفاتورة" : "Invoice Number"}>
            <input style={inp} value={generatingNum ? "…" : invoiceNumber} disabled={generatingNum} onChange={(e) => setInvoiceNumber(e.target.value)} />
          </Field>
          <Field label={t("finInvoiceLang", lang)}>
            <select style={{ ...inp, height: 36 }} value={invLang} onChange={(e) => setInvLang(e.target.value)}>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </Field>
          <Field label={t("finInvoiceDate", lang)}>
            <input type="date" style={inp} value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
          </Field>
          <Field label={t("finDueDate", lang)}>
            <input type="date" style={inp} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
          <Field label={lang === "ar" ? "اسم العميل" : "Customer Name"}>
            <input style={inp} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </Field>
          <Field label={t("companyName", lang)}>
            <input style={inp} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
          </Field>
          <Field label={t("phone", lang)}>
            <input style={inp} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label={t("email", lang)}>
            <input type="email" style={inp} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t("city", lang)}>
            <input style={inp} value={city} onChange={(e) => setCity(e.target.value)} />
          </Field>
          <Field label={lang === "ar" ? "الحالة" : "Status"}>
            {["paid", "partially_paid"].includes(editInvoice?.status ?? "") ? (
              // Payment-derived statuses are read-only. No manual transition allowed
              // until a refund/reversal workflow is implemented (enforced by DB trigger).
              <span className="inline-flex items-center px-2 py-1 rounded text-xs font-semibold"
                style={{ background: INVOICE_STATUS[editInvoice!.status].bg, color: INVOICE_STATUS[editInvoice!.status].color }}>
                {INVOICE_STATUS[editInvoice!.status][lang]}
              </span>
            ) : (
              <select style={{ ...inp, height: 36 }} value={status} onChange={(e) => setStatus(e.target.value)}>
                {Object.entries(INVOICE_STATUS)
                  .filter(([k]) => !["paid", "partially_paid"].includes(k))
                  .map(([k, v]) => <option key={k} value={k}>{v[lang]}</option>)}
              </select>
            )}
          </Field>
        </div>
      </div>

      {/* Line items */}
      <div className="rounded-xl p-5 space-y-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("finInvoiceLines", lang)}</p>
          {!itemsLocked && (
            <button
              onClick={() => setLines((prev) => [...prev, newLine()])}
              className="text-xs font-semibold flex items-center gap-1 px-2.5 py-1 rounded"
              style={{ background: C.actionDim, color: C.action }}
            >
              <Plus size={12} />
              {t("finAddLine", lang)}
            </button>
          )}
        </div>

        {/* Locked banner */}
        {itemsLocked && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium"
            style={{ background: C.warning + "14", border: `1px solid ${C.warning}33`, color: C.warning }}
          >
            <span>⚠</span>
            {t("finItemsLocked", lang)}
          </div>
        )}

        {lines.map((line) => {
          const { lineTotal } = calcLine(line);
          const linkedInv = line.inventory_id ? invItems.find((i) => i.id === line.inventory_id) : null;
          const requestedQty = parseFloat(line.quantity) || 0;
          const stockWarning = linkedInv != null && requestedQty > linkedInv.quantity_in_stock;
          const search = pickerSearch[line._k] ?? "";
          const pickerResults = search.length >= 1
            ? invItems.filter((i) =>
                i.product_name.toLowerCase().includes(search.toLowerCase()) ||
                (i.product_name_ar ?? "").includes(search) ||
                (i.sku ?? "").toLowerCase().includes(search.toLowerCase())
              ).slice(0, 8)
            : [];

          return (
            <div key={line._k} className="rounded-lg p-3 space-y-2" style={{ background: C.surface2, border: `1px solid ${stockWarning ? C.warning : C.borderLight}` }}>

              {/* Inventory picker row */}
              {!itemsLocked && (
                <div className="relative">
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>
                    {t("finPickFromInventory", lang)}
                    {linkedInv && (
                      <span className="ml-2 font-normal" style={{ color: C.success }}>
                        {t("finStockAvailable", lang)} {linkedInv.quantity_in_stock} {linkedInv.unit ?? ""}
                      </span>
                    )}
                    {stockWarning && (
                      <span className="ml-2 font-semibold" style={{ color: C.warning }}>
                        ⚠ {t("finStockInsufficient", lang)}
                      </span>
                    )}
                  </label>
                  {line.inventory_id ? (
                    <div className="flex items-center gap-2">
                      <div
                        className="flex-1 px-3 py-1.5 rounded text-xs font-medium flex items-center gap-2"
                        style={{ background: C.actionDim, border: `1px solid ${C.action}33`, color: C.action }}
                      >
                        <span>{linkedInv?.product_name ?? line.product_name}</span>
                        {linkedInv?.sku && <span style={{ color: C.mutedDim }}>· {linkedInv.sku}</span>}
                      </div>
                      <button
                        onClick={() => clearInventoryLink(line._k)}
                        className="text-xs px-2 py-1.5 rounded border transition-colors"
                        style={{ borderColor: C.border, color: C.muted, background: C.surface }}
                      >
                        {t("finClearPicker", lang)}
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        style={inp}
                        placeholder={lang === "ar" ? "ابحث بالاسم أو SKU…" : "Search name or SKU…"}
                        value={search}
                        onChange={(e) => setPickerSearch((prev) => ({ ...prev, [line._k]: e.target.value }))}
                      />
                      {pickerResults.length > 0 && (
                        <div
                          className="absolute z-10 mt-1 w-full rounded-lg overflow-hidden"
                          style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}
                        >
                          {pickerResults.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 flex items-center justify-between transition-colors"
                              style={{ borderBottom: `1px solid ${C.borderLight}` }}
                              onClick={() => pickInventoryItem(line._k, item)}
                            >
                              <div>
                                <span style={{ color: C.text }}>{item.product_name}</span>
                                {item.sku && <span className="ml-1.5" style={{ color: C.mutedDim }}>({item.sku})</span>}
                                {item.product_name_ar && <div style={{ color: C.mutedDim }}>{item.product_name_ar}</div>}
                              </div>
                              <div className="text-right ml-3 shrink-0">
                                {item.price_list?.selling_price != null && (
                                  <div style={{ color: C.action }}>QAR {fmtQAR(item.price_list.selling_price)}</div>
                                )}
                                <div style={{ color: item.quantity_in_stock > 0 ? C.success : C.danger }}>
                                  {t("finStockAvailable", lang)} {item.quantity_in_stock}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Product name fields */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{lang === "ar" ? "المنتج (EN)" : "Product (EN)"}</label>
                  <input style={{ ...inp, opacity: itemsLocked ? 0.7 : 1 }} disabled={itemsLocked} value={line.product_name} onChange={(e) => updateLine(line._k, "product_name", e.target.value)} />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{lang === "ar" ? "المنتج (AR)" : "Product (AR)"}</label>
                  <input style={{ ...inp, direction: "rtl", opacity: itemsLocked ? 0.7 : 1 }} disabled={itemsLocked} value={line.product_name_ar} onChange={(e) => updateLine(line._k, "product_name_ar", e.target.value)} />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{t("description", lang)}</label>
                <input style={{ ...inp, opacity: itemsLocked ? 0.7 : 1 }} disabled={itemsLocked} value={line.description} onChange={(e) => updateLine(line._k, "description", e.target.value)} />
              </div>
              <div className="grid grid-cols-5 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{t("qty", lang)}</label>
                  <input type="number" min="0" style={{ ...inp, opacity: itemsLocked ? 0.7 : 1, borderColor: stockWarning ? C.warning : undefined }} disabled={itemsLocked} value={line.quantity} onChange={(e) => updateLine(line._k, "quantity", e.target.value)} />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{lang === "ar" ? "الوحدة" : "Unit"}</label>
                  <input style={{ ...inp, opacity: itemsLocked ? 0.7 : 1 }} disabled={itemsLocked} value={line.unit} onChange={(e) => updateLine(line._k, "unit", e.target.value)} />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{t("unitPriceQAR", lang)}</label>
                  <input type="number" min="0" step="0.01" style={{ ...inp, opacity: itemsLocked ? 0.7 : 1 }} disabled={itemsLocked} value={line.unit_price} onChange={(e) => updateLine(line._k, "unit_price", e.target.value)} />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{t("discPct", lang)}</label>
                  <input type="number" min="0" max="100" step="0.1" style={{ ...inp, opacity: itemsLocked ? 0.7 : 1 }} disabled={itemsLocked} value={line.discount_percent} onChange={(e) => updateLine(line._k, "discount_percent", e.target.value)} />
                </div>
                <div className="flex items-end justify-between">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: C.muted }}>{t("lineTotLabel", lang)}</label>
                    <div className="text-sm font-semibold tabular-nums h-9 flex items-center" style={{ color: C.text }}>QAR {fmtQAR(lineTotal)}</div>
                  </div>
                  {lines.length > 1 && !itemsLocked && (
                    <button onClick={() => removeLine(line._k)} className="p-1 rounded hover:bg-red-50 mb-0.5 ml-2">
                      <X size={13} style={{ color: C.danger }} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Totals */}
        <div className="flex justify-end pt-2">
          <div className="w-64 space-y-1">
            {discountAmount > 0 && (
              <>
                <div className="flex justify-between text-sm" style={{ color: C.muted }}>
                  <span>{t("subtotalLabel", lang)}</span>
                  <span className="tabular-nums">QAR {fmtQAR(subtotal + discountAmount)}</span>
                </div>
                <div className="flex justify-between text-sm" style={{ color: C.muted }}>
                  <span>{t("discountAmtLabel", lang)}</span>
                  <span className="tabular-nums">({fmtQAR(discountAmount)})</span>
                </div>
              </>
            )}
            <div
              className="flex justify-between text-sm font-bold pt-1"
              style={{ color: C.action, borderTop: `2px solid ${C.action}` }}
            >
              <span>{t("totalQAR", lang)}</span>
              <span className="tabular-nums">QAR {fmtQAR(totalAmount)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Terms + Payment */}
      <div className="rounded-xl p-5 space-y-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.muted }}>{t("quotTerms", lang)}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("paymentTermsLabel", lang)}>
            <input style={inp} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
          </Field>
          <Field label={t("deliveryTermsLabel", lang)}>
            <input style={inp} value={deliveryTerms} onChange={(e) => setDeliveryTerms(e.target.value)} />
          </Field>
          <div>
            <LabelEl>{t("finAmountPaid", lang)}</LabelEl>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm font-semibold tabular-nums" style={{ color: (editInvoice?.amount_paid ?? 0) > 0 ? C.success : C.mutedDim }}>
                QAR {fmtQAR(editInvoice?.amount_paid ?? 0)}
              </span>
              {editInvoice && !["draft", "cancelled"].includes(editInvoice.status) && (
                <button
                  type="button"
                  onClick={() => setPayModalOpen(true)}
                  className="px-2.5 py-1 text-xs font-semibold rounded flex items-center gap-1"
                  style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}33` }}
                >
                  <History size={11} />
                  {t("finInvoicePayments", lang)}
                </button>
              )}
            </div>
          </div>
          <Field label={t("notes", lang)}>
            <input style={inp} value={invNotes} onChange={(e) => setInvNotes(e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm rounded-lg border"
          style={{ borderColor: C.border, color: C.muted, background: C.surface }}
        >
          {t("cancel", lang)}
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 text-sm font-semibold rounded-lg flex items-center gap-1.5 disabled:opacity-60"
          style={{ background: C.action, color: "#fff" }}
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {t("finSaveInvoice", lang)}
        </button>
      </div>

      {payModalOpen && editInvoice && (
        <InvoicePaymentHistoryModal
          lang={lang}
          invoice={editInvoice}
          onClose={() => setPayModalOpen(false)}
          onUpdated={onSave}
        />
      )}
    </div>
  );
}

// ─── InvoicesSection ──────────────────────────────────────────────────────────

function InvoicesSection({ lang }: { lang: Lang }) {
  const [view, setView] = useState<"list" | "form">("list");
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editInvoice, setEditInvoice] = useState<SalesInvoice | null>(null);
  const [editItems, setEditItems] = useState<SalesInvoiceItem[]>([]);
  const [printData, setPrintData] = useState<{ invoice: SalesInvoice; items: SalesInvoiceItem[] } | null>(null);
  const [fb, setFb] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const inp = inputStyle();

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("sales_invoices").select("*").order("created_at", { ascending: false });
    setInvoices(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  function showFb(type: "success" | "error", text: string) {
    setFb({ type, text });
    setTimeout(() => setFb(null), 3500);
  }

  async function openEdit(invoice: SalesInvoice) {
    const { data } = await supabase.from("sales_invoice_items").select("*").eq("invoice_id", invoice.id).order("created_at");
    setEditInvoice(invoice);
    setEditItems(data ?? []);
    setView("form");
  }

  async function handleDelete(invoice: SalesInvoice) {
    if (!window.confirm(lang === "ar" ? "هل تريد حذف هذه الفاتورة؟" : "Delete this invoice?")) return;
    const { error } = await supabase.from("sales_invoices").delete().eq("id", invoice.id);
    if (error) { showFb("error", t("finInvoiceDeleteErr", lang)); return; }
    setInvoices((prev) => prev.filter((x) => x.id !== invoice.id));
    showFb("success", t("finInvoiceDeleted", lang));
  }

  async function openPrint(invoice: SalesInvoice) {
    const { data } = await supabase.from("sales_invoice_items").select("*").eq("invoice_id", invoice.id).order("created_at");
    setPrintData({ invoice, items: data ?? [] });
  }

  if (view === "form") {
    return (
      <InvoiceFormView
        lang={lang}
        editInvoice={editInvoice}
        editItems={editItems}
        onSave={() => {
          setView("list");
          setEditInvoice(null);
          setEditItems([]);
          load();
        }}
        onCancel={() => {
          setView("list");
          setEditInvoice(null);
          setEditItems([]);
        }}
      />
    );
  }

  const filtered = invoices.filter((x) => {
    if (statusFilter !== "all" && x.status !== statusFilter) return false;
    if (search) {
      const n = search.toLowerCase();
      return [x.invoice_number, x.customer_name, x.company_name].some((v) => (v ?? "").toLowerCase().includes(n));
    }
    return true;
  });

  const totalRevenue = invoices.reduce((s, x) => s + x.total_amount, 0);
  const collected = invoices.reduce((s, x) => s + x.amount_paid, 0);
  const outstanding = totalRevenue - collected;

  return (
    <div className="space-y-4">
      <StatStrip stats={[
        { label: lang === "ar" ? "إجمالي الفواتير" : "Total Invoiced", value: `QAR ${fmtQAR(totalRevenue)}`, accent: C.action },
        { label: lang === "ar" ? "محصل" : "Collected", value: `QAR ${fmtQAR(collected)}`, accent: C.success },
        { label: lang === "ar" ? "متبقي" : "Outstanding", value: `QAR ${fmtQAR(outstanding)}`, accent: outstanding > 0 ? C.warning : C.success },
        { label: lang === "ar" ? "عدد الفواتير" : "Invoices", value: invoices.length },
      ]} />

      <Feedback msg={fb} />

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.mutedDim }} />
          <input
            style={{ ...inp, paddingLeft: 30 }}
            placeholder={lang === "ar" ? "بحث بالعميل أو الفاتورة…" : "Search customer or invoice…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          style={{ ...inp, width: "auto", minWidth: 130 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">{lang === "ar" ? "جميع الحالات" : "All Statuses"}</option>
          {Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v[lang]}</option>)}
        </select>
        <button
          onClick={() => { setEditInvoice(null); setEditItems([]); setView("form"); }}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          style={{ background: C.action, color: "#fff" }}
        >
          <Plus size={13} />
          {t("finAddInvoice", lang)}
        </button>
      </div>

      {loading ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState message={invoices.length === 0 ? t("finNoInvoices", lang) : (lang === "ar" ? "لا توجد نتائج." : "No results.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th lang={lang}>{t("finInvoiceNo", lang)}</Th>
              <Th lang={lang}>{t("finInvoiceDate", lang)}</Th>
              <Th lang={lang}>{lang === "ar" ? "العميل" : "Customer"}</Th>
              <Th lang={lang}>{t("totalQAR", lang)}</Th>
              <Th lang={lang}>{t("finAmountPaid", lang)}</Th>
              <Th lang={lang}>{lang === "ar" ? "الحالة" : "Status"}</Th>
              <Th lang={lang}>{t("actions", lang)}</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((inv) => {
              const cfg = INVOICE_STATUS[inv.status] ?? INVOICE_STATUS.draft;
              return (
                <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                  <Td>
                    <span className="font-semibold" style={{ color: C.action }}>{inv.invoice_number}</span>
                  </Td>
                  <Td>{fmtDate(inv.invoice_date)}</Td>
                  <Td>
                    <span style={{ color: C.text }}>{inv.customer_name}</span>
                    {inv.company_name && <div className="text-[11px]" style={{ color: C.mutedDim }}>{inv.company_name}</div>}
                  </Td>
                  <Td><span className="tabular-nums font-semibold">QAR {fmtQAR(inv.total_amount)}</span></Td>
                  <Td><span className="tabular-nums" style={{ color: C.success }}>QAR {fmtQAR(inv.amount_paid)}</span></Td>
                  <Td><StatusBadge color={cfg.color} bg={cfg.bg} label={cfg[lang]} /></Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <button title={t("finPrintInvoice", lang)} onClick={() => openPrint(inv)} className="p-1 rounded hover:bg-gray-100 transition-colors">
                        <Printer size={14} style={{ color: C.muted }} />
                      </button>
                      <button title={t("edit", lang)} onClick={() => openEdit(inv)} className="p-1 rounded hover:bg-gray-100 transition-colors">
                        <Pencil size={13} style={{ color: C.muted }} />
                      </button>
                      <button title={t("delete", lang)} onClick={() => handleDelete(inv)} className="p-1 rounded hover:bg-red-50 transition-colors">
                        <Trash2 size={13} style={{ color: C.danger }} />
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {printData && (
        <InvoicePrintModal
          invoice={printData.invoice}
          items={printData.items}
          lang={lang}
          onClose={() => setPrintData(null)}
        />
      )}
    </div>
  );
}

// ─── SummarySection ───────────────────────────────────────────────────────────

function SummarySection({ lang }: { lang: Lang }) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    revenue: 0,
    paidToSuppliers: 0,
    totalExpenses: 0,
    netProfit: 0,
    outstandingPayables: 0,
    invoiceCount: 0,
    expenseCount: 0,
    payableCount: 0,
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [invRes, payRes, expRes] = await Promise.all([
      supabase.from("sales_invoices").select("amount_paid, total_amount, status"),
      supabase.from("factory_payables").select("amount_paid, total_amount, status"),
      supabase.from("expenses").select("amount"),
    ]);
    const revenue = (invRes.data ?? []).reduce((s, x) => s + (x.amount_paid ?? 0), 0);
    const paidToSuppliers = (payRes.data ?? []).reduce((s, x) => s + (x.amount_paid ?? 0), 0);
    const totalExpenses = (expRes.data ?? []).reduce((s, x) => s + x.amount, 0);
    const outstandingPayables = (payRes.data ?? [])
      .filter((x) => x.status === "unpaid" || x.status === "partially_paid")
      .reduce((s, x) => s + (x.total_amount - x.amount_paid), 0);
    setStats({
      revenue,
      paidToSuppliers,
      totalExpenses,
      netProfit: revenue - paidToSuppliers - totalExpenses,
      outstandingPayables,
      invoiceCount: invRes.data?.length ?? 0,
      expenseCount: expRes.data?.length ?? 0,
      payableCount: payRes.data?.length ?? 0,
    });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState />;

  const cards = [
    { label: t("finNetRevenue", lang),        value: `QAR ${fmtQAR(stats.revenue)}`,           accent: C.action,   bg: C.actionDim,      icon: <CircleDollarSign size={18} /> },
    { label: t("finPaidToSuppliers", lang),   value: `QAR ${fmtQAR(stats.paidToSuppliers)}`,   accent: C.danger,   bg: C.danger + "12",  icon: <Building2 size={18} /> },
    { label: t("finTotalExpensesAll", lang),  value: `QAR ${fmtQAR(stats.totalExpenses)}`,      accent: C.warning,  bg: C.warning + "12", icon: <Receipt size={18} /> },
    { label: t("finOutstandingPayables", lang), value: `QAR ${fmtQAR(stats.outstandingPayables)}`, accent: C.danger, bg: C.danger + "0a", icon: <CreditCard size={18} /> },
  ];

  const netOk = stats.netProfit >= 0;

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl p-4 flex items-start gap-3"
            style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}
          >
            <span
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: card.bg, color: card.accent }}
            >
              {card.icon}
            </span>
            <div className="min-w-0">
              <p className="text-base font-bold tabular-nums leading-tight" style={{ color: card.accent }}>{card.value}</p>
              <p className="text-[10px] uppercase tracking-wider font-semibold mt-0.5" style={{ color: C.mutedDim }}>{card.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Net profit hero */}
      <div
        className="rounded-xl p-6 flex items-center gap-5"
        style={{ background: netOk ? C.success + "0c" : C.danger + "0c", border: `1px solid ${netOk ? C.success : C.danger}28` }}
      >
        <span
          className="w-14 h-14 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: netOk ? C.success + "18" : C.danger + "18", color: netOk ? C.success : C.danger }}
        >
          <TrendingUp size={26} />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: C.mutedDim }}>{t("finNetProfit", lang)}</p>
          <p className="text-3xl font-bold tabular-nums" style={{ color: netOk ? C.success : C.danger }}>
            QAR {fmtQAR(stats.netProfit)}
          </p>
          <p className="text-xs mt-1.5" style={{ color: C.mutedDim }}>
            {lang === "ar"
              ? `الإيرادات (${fmtQAR(stats.revenue)}) − الموردون (${fmtQAR(stats.paidToSuppliers)}) − المصروفات (${fmtQAR(stats.totalExpenses)})`
              : `Revenue (${fmtQAR(stats.revenue)}) − Suppliers (${fmtQAR(stats.paidToSuppliers)}) − Expenses (${fmtQAR(stats.totalExpenses)})`}
          </p>
        </div>
      </div>

      {/* Volume counts */}
      <StatStrip stats={[
        { label: lang === "ar" ? "فواتير المبيعات" : "Sales Invoices", value: stats.invoiceCount },
        { label: lang === "ar" ? "مستحقات الموردين" : "Factory Payables", value: stats.payableCount },
        { label: lang === "ar" ? "المصروفات" : "Expense Entries", value: stats.expenseCount },
      ]} />
    </div>
  );
}

// ─── FinanceTab ───────────────────────────────────────────────────────────────

export function FinanceTab({ lang }: { lang: Lang }) {
  const [activeTab, setActiveTab] = useState<FinanceSubTab>("payables");

  const tabs: { key: FinanceSubTab; label: string; icon: React.ReactNode }[] = [
    { key: "payables",  label: t("finPayables", lang),    icon: <Building2 size={13} /> },
    { key: "expenses",  label: t("finExpenses", lang),    icon: <Receipt size={13} /> },
    { key: "invoices",  label: t("finInvoices", lang),    icon: <FileText size={13} /> },
    { key: "summary",   label: t("finSummaryTab", lang),  icon: <TrendingUp size={13} /> },
  ];

  return (
    <div className="space-y-4">
      <SectionHeader
        title={t("finance", lang)}
        subtitle={lang === "ar" ? "مستحقات المصانع، المصروفات، فواتير المبيعات، وملخص الأرباح." : "Factory payables, expenses, sales invoices, and profit summary."}
        icon={<Wallet size={15} />}
      />

      {/* Sub-tab nav */}
      <div
        className="flex items-center gap-1 p-1 rounded-lg w-fit"
        style={{ background: C.surface2, border: `1px solid ${C.border}` }}
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-all"
              style={{
                background: active ? C.surface : "transparent",
                color: active ? C.action : C.muted,
                boxShadow: active ? C.shadow : "none",
                border: active ? `1px solid ${C.border}` : "1px solid transparent",
              }}
            >
              <span style={{ color: active ? C.action : C.mutedDim }}>{tab.icon}</span>
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Section content */}
      {activeTab === "payables"  && <PayablesSection  lang={lang} />}
      {activeTab === "expenses"  && <ExpensesSection  lang={lang} />}
      {activeTab === "invoices"  && <InvoicesSection  lang={lang} />}
      {activeTab === "summary"   && <SummarySection   lang={lang} />}
    </div>
  );
}
