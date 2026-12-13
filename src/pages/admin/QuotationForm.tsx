import { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { CompanyIdentity, companyName as legalCompanyName, useCompanySettings, useProductThumbnails, ProductThumbnail } from "@/components/admin/CommercialDocument";
import {
  ArrowLeft, Plus, Trash2, Copy, Printer, FileText,
  CheckCircle, AlertCircle, Loader2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { ProductRequest, Quotation, PriceListItem } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t, T } from "@/components/admin/i18n";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import type { BadgeColor } from "@/components/admin/StatusBadge";
import { inputStyle, LabelEl } from "@/components/admin/formControls";

// ─── Types ───────────────────────────────────────────────────────────────────

interface LineItem {
  _key: string;
  id?: string;
  product_name: string;
  product_name_ar?: string;
  unit?: string;
  description?: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  price_list_id?: string;
  product_id?: string | null;
  inventory_id?: string | null;
}

export interface QuotationFormProps {
  lang: Lang;
  fromRequest?: ProductRequest;
  quotationId?: string;
  onClose: () => void;
  onSaved?: (quotation: Quotation) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function lineTotal(item: LineItem): number {
  const gross = item.quantity * item.unit_price;
  return gross * (1 - item.discount_percent / 100);
}

function lineDiscount(item: LineItem): number {
  return item.quantity * item.unit_price * (item.discount_percent / 100);
}

function fmtQAR(v: number): string {
  return `QAR ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function statusBadgeColor(status: string): BadgeColor {
  switch (status) {
    case "approved":
    case "accepted":
    case "converted": return "green";
    case "sent":
    case "follow_up":
    case "generated": return "blue";
    case "rejected":  return "red";
    case "revised":
    case "cancelled":
    case "expired":   return "yellow";
    default:          return "gray";
  }
}

async function generateQuotationNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CARZIX-QTN-${year}-`;
  const { data } = await supabase
    .from("quotations")
    .select("quotation_number")
    .like("quotation_number", `${prefix}%`)
    .order("quotation_number", { ascending: false })
    .limit(1);
  const last = data?.[0]?.quotation_number;
  const seq = last ? parseInt(last.slice(prefix.length), 10) + 1 : 1;
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

async function copyToClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(value); return true; } catch { /* fall through */ }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  } catch { return false; }
}

// ─── Email template ───────────────────────────────────────────────────────────

function buildEmailSubject(qNumber: string): string {
  return `Quotation from CARZIX Qatar – ${qNumber}`;
}

function buildEmailBody(customerName: string, companyName: string, lang: "en" | "ar", legalName: string): string {
  if (lang === "ar") {
    const recipient = companyName || customerName;
    return `السادة / ${recipient} المحترمين،\n\nتحية طيبة وبعد،\n\nنشكر لكم اهتمامكم بمنتجات CARZIX، ويسعدنا إرفاق عرض السعر الخاص بالمنتجات المطلوبة.\n\nفي حال وجود أي استفسار، يسعدنا التواصل معكم.\n\nوتفضلوا بقبول فائق الاحترام،\n${legalName || "CARZIX Qatar"}`;
  }
  return `Dear ${customerName},\n\nThank you for your interest in CARZIX products.\n\nPlease find attached our quotation for the requested items.\n\nShould you require any clarification, please feel free to contact us.\n\nBest regards,\n${legalName || "CARZIX Qatar"}`;
}

// ─── Print labels ─────────────────────────────────────────────────────────────

const PL = {
  en: {
    title: "QUOTATION",
    number: "Quotation No.",
    date: "Date",
    validUntil: "Valid Until",
    billTo: "Bill To",
    no: "#",
    product: "Product",
    qty: "Qty",
    unitPrice: "Unit Price",
    discPct: "Disc. %",
    lineTotal: "Total",
    subtotal: "Subtotal",
    discountAmt: "Discount",
    total: "TOTAL",
    currency: "QAR",
    paymentTerms: "Payment Terms",
    deliveryTerms: "Delivery Terms",
    notes: "Notes",
    preparedBy: "Prepared by / Authorized Signature",
    custSig: "Customer Signature & Stamp",
    company: "Doha International Trading Co.",
    brand: "CARZIX Qatar",
    tagline: "Exclusive Distributor of CARZIX in Qatar",
    footer: "Doha, Qatar  ·  info@carzix.com",
  },
  ar: {
    title: "عرض سعر",
    number: "رقم العرض",
    date: "التاريخ",
    validUntil: "صالح حتى",
    billTo: "إلى",
    no: "#",
    product: "المنتج",
    qty: "الكمية",
    unitPrice: "سعر الوحدة",
    discPct: "خصم %",
    lineTotal: "الإجمالي",
    subtotal: "المجموع الفرعي",
    discountAmt: "الخصم",
    total: "الإجمالي",
    currency: "ريال",
    paymentTerms: "شروط الدفع",
    deliveryTerms: "شروط التسليم",
    notes: "ملاحظات",
    preparedBy: "توقيع المُعِدّ / المخوَّل",
    custSig: "توقيع العميل وختمه",
    company: "شركة الدوحة العالمية للتجارة",
    brand: "CARZIX قطر",
    tagline: "الوكيل الحصري لعلامة CARZIX في دولة قطر",
    footer: "الدوحة، قطر  ·  info@carzix.com",
  },
} as const;

function formatDate(iso: string, loc: string): string {
  return new Date(iso).toLocaleDateString(loc, { year: "numeric", month: "long", day: "numeric" });
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

// ─── QuotationDocument (print-ready A4 layout) ────────────────────────────────

interface DocProps {
  quotationNumber: string;
  customerName: string;
  companyName: string;
  email: string;
  phone: string;
  city: string;
  items: LineItem[];
  subtotal: number;
  discountAmount: number;
  total: number;
  validityDays: number;
  paymentTerms: string;
  deliveryTerms: string;
  notes: string;
  quotLang: "en" | "ar";
  createdAt: string;
}

function QuotationDocument({
  quotationNumber, customerName, companyName, email, phone, city,
  items, subtotal, discountAmount, total,
  validityDays, paymentTerms, deliveryTerms, notes,
  quotLang, createdAt,
}: DocProps) {
  const pl = PL[quotLang];
  const {profile} = useCompanySettings();
  const thumbnail = useProductThumbnails(items);
  const isRTL = quotLang === "ar";
  const locale = quotLang === "ar" ? "ar-QA" : "en-GB";
  const dateStr = formatDate(createdAt, locale);
  const validStr = formatDate(addDays(createdAt, validityDays), locale);
  const fmtMoney = (v: number) => `${pl.currency} ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div
      dir={isRTL ? "rtl" : "ltr"}
      style={{
        background: "#ffffff",
        color: "#1a1a1a",
        fontFamily: isRTL ? "'Segoe UI', Tahoma, Arial, sans-serif" : "'Segoe UI', Arial, sans-serif",
        maxWidth: 820,
        margin: "0 auto",
        padding: "48px 48px 60px",
        boxShadow: "0 4px 32px rgba(0,0,0,0.12)",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 40 }}>
        <div>
          <div style={{ fontSize: 28, fontWeight: 900, letterSpacing: 3, color: "#0F4C75", marginBottom: 4 }}>
            CARZIX
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#555", lineHeight: 1.6 }}>
            <CompanyIdentity profile={profile} lang={quotLang} />
          </div>
        </div>
        <div style={{ textAlign: isRTL ? "left" : "right" }}>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#0F4C75", letterSpacing: 2, marginBottom: 8 }}>
            {pl.title}
          </div>
          <div style={{ fontSize: 12, color: "#333", lineHeight: 1.8 }}>
            <div><strong>{pl.number}:</strong> {quotationNumber}</div>
            <div><strong>{pl.date}:</strong> {dateStr}</div>
            <div><strong>{pl.validUntil}:</strong> {validStr}</div>
          </div>
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 2, background: "#0F4C75", marginBottom: 28 }} />

      {/* Bill To */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 2, color: "#0F4C75", textTransform: "uppercase", marginBottom: 8 }}>
          {pl.billTo}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: "#1a1a1a", marginBottom: 3 }}>{customerName}</div>
        {companyName && <div style={{ fontSize: 13, color: "#333" }}>{companyName}</div>}
        {city && <div style={{ fontSize: 13, color: "#333" }}>{city}</div>}
        {email && <div style={{ fontSize: 12, color: "#555" }}>{email}</div>}
        {phone && <div style={{ fontSize: 12, color: "#555" }}>{phone}</div>}
      </div>

      {/* Items table */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 24, fontSize: 12 }}>
        <thead>
          <tr style={{ background: "#0F4C75", color: "#ffffff" }}>
            <th style={{ padding: "10px 12px", textAlign: isRTL ? "right" : "left", width: 32 }}>{pl.no}</th>
            <th style={{ padding: "10px 12px", textAlign: isRTL ? "right" : "left" }}>{pl.product}</th>
            <th style={{ padding: "10px 12px", textAlign: "center", width: 60 }}>{pl.qty}</th>
            <th style={{ padding: "10px 12px", textAlign: "center", width: 120 }}>{pl.unitPrice}</th>
            <th style={{ padding: "10px 12px", textAlign: "center", width: 70 }}>{pl.discPct}</th>
            <th style={{ padding: "10px 12px", textAlign: isRTL ? "left" : "right", width: 130 }}>{pl.lineTotal}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={item._key} style={{ background: i % 2 === 0 ? "#f8f9fb" : "#ffffff", borderBottom: "1px solid #e8e8e8" }}>
              <td style={{ padding: "10px 12px", color: "#666", textAlign: isRTL ? "right" : "left" }}>{i + 1}</td>
              <td style={{ padding: "10px 12px", fontWeight: 500, textAlign: isRTL ? "right" : "left" }}><ProductThumbnail src={thumbnail(item)} />{isRTL ? (item.product_name_ar || item.product_name) : item.product_name}{item.unit && <div style={{fontSize:11,color:"#555"}}>{item.unit}</div>}</td>
              <td style={{ padding: "10px 12px", textAlign: "center" }}>{item.quantity}</td>
              <td style={{ padding: "10px 12px", textAlign: "center", fontVariantNumeric: "tabular-nums" }}>
                {fmtMoney(item.unit_price)}
              </td>
              <td style={{ padding: "10px 12px", textAlign: "center", color: "#555" }}>
                {item.discount_percent > 0 ? `${item.discount_percent}%` : "—"}
              </td>
              <td style={{ padding: "10px 12px", textAlign: isRTL ? "left" : "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {fmtMoney(lineTotal(item))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div style={{ display: "flex", justifyContent: isRTL ? "flex-start" : "flex-end", marginBottom: 32 }}>
        <div style={{ width: 280 }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13, color: "#555" }}>
            <span>{pl.subtotal}</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtMoney(subtotal)}</span>
          </div>
          {discountAmount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13, color: "#c0392b" }}>
              <span>{pl.discountAmt}</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>-{fmtMoney(discountAmount)}</span>
            </div>
          )}
          <div style={{ height: 2, background: "#0F4C75", margin: "8px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 16, fontWeight: 800, color: "#0F4C75" }}>
            <span>{pl.total}</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtMoney(total)}</span>
          </div>
        </div>
      </div>

      {/* Terms */}
      {(paymentTerms || deliveryTerms) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 24, padding: 16, background: "#f8f9fb", borderRadius: 6, fontSize: 12 }}>
          {paymentTerms && (
            <div>
              <div style={{ fontWeight: 700, color: "#0F4C75", marginBottom: 4 }}>{pl.paymentTerms}</div>
              <div style={{ color: "#333", lineHeight: 1.5 }}>{paymentTerms}</div>
            </div>
          )}
          {deliveryTerms && (
            <div>
              <div style={{ fontWeight: 700, color: "#0F4C75", marginBottom: 4 }}>{pl.deliveryTerms}</div>
              <div style={{ color: "#333", lineHeight: 1.5 }}>{deliveryTerms}</div>
            </div>
          )}
        </div>
      )}

      {/* Notes */}
      {notes && (
        <div style={{ marginBottom: 32, padding: 16, background: "#fffbf0", border: "1px solid #D4AF3744", borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 700, color: "#0F4C75", marginBottom: 6 }}>{pl.notes}</div>
          <div style={{ color: "#333", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{notes}</div>
        </div>
      )}

      {/* Signatures */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 40, marginTop: 48 }}>
        <div>
          <div style={{ borderTop: "2px solid #1a1a1a", paddingTop: 10 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 600 }}>{pl.preparedBy}</div>
          </div>
        </div>
        <div>
          <div style={{ borderTop: "2px solid #1a1a1a", paddingTop: 10 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 600 }}>{pl.custSig}</div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{ marginTop: 48, paddingTop: 16, borderTop: "1px solid #e0e0e0", textAlign: "center", fontSize: 11, color: "#999" }}>
        <strong style={{ color: "#0F4C75" }}>CARZIX Qatar</strong>  ·  {legalCompanyName(profile, quotLang)}
      </div>
    </div>
  );
}

// ─── PrintPortal ──────────────────────────────────────────────────────────────

function PrintPortal({
  active,
  onClose,
  docProps,
}: {
  active: boolean;
  onClose: () => void;
  docProps: DocProps;
}) {
  useEffect(() => {
    if (!active) return;
    const style = document.createElement("style");
    style.id = "cz-print-media";
    style.textContent = [
      "@media print {",
      "  body > *:not(#cz-print-portal) { display: none !important; }",
      "  #cz-print-portal { display: block !important; position: static !important; overflow: visible !important; background: #fff !important; }",
      "  #cz-print-toolbar { display: none !important; }",
      "}",
    ].join("\n");
    document.head.appendChild(style);
    return () => { document.getElementById("cz-print-media")?.remove(); };
  }, [active]);

  return createPortal(
    <div
      id="cz-print-portal"
      style={{
        display: active ? "block" : "none",
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        overflowY: "auto",
        background: "#f0f0f0",
      }}
    >
      {/* Control bar — hidden on print */}
      <div
        id="cz-print-toolbar"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          background: "#111",
          padding: "10px 20px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
        }}
      >
        <button
          onClick={() => window.print()}
          style={{ background: "#D4AF37", color: "#000", padding: "8px 18px", borderRadius: 8, fontWeight: 700, fontSize: 13, border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
        >
          <Printer size={14} /> Print / PDF
        </button>
        <button
          onClick={onClose}
          style={{ background: "transparent", color: "#aaa", padding: "8px 14px", borderRadius: 8, fontWeight: 600, fontSize: 13, border: "1px solid #444", cursor: "pointer" }}
        >
          ✕ Close Preview
        </button>
        <span style={{ color: "#666", fontSize: 11 }}>Tip: in Print dialog, set "Destination" to Save as PDF for a PDF file</span>
      </div>

      {/* Document */}
      <div style={{ padding: "32px 20px 60px" }}>
        <QuotationDocument {...docProps} />
      </div>
    </div>,
    document.body
  );
}

// ─── QuotationForm ────────────────────────────────────────────────────────────

const STATUSES = [
  "draft", "sent", "follow_up", "revised", "approved", "rejected", "cancelled", "converted",
] as const;

const STATUS_LABEL_KEYS: Record<string, keyof typeof T> = {
  draft:     "statusDraft",
  generated: "statusGenerated",
  sent:      "statusSent",
  follow_up: "statusFollowUp",
  revised:   "statusRevised",
  approved:  "statusApproved",
  accepted:  "statusAccepted",
  rejected:  "statusRejected",
  cancelled: "statusCancelled",
  converted: "statusConverted",
  expired:   "statusExpired",
};

export function QuotationForm({
  lang, fromRequest, quotationId, onClose, onSaved,
}: QuotationFormProps) {
  const isRTL = lang === "ar";
  const inp = inputStyle();
  const {profile: sellerProfile} = useCompanySettings();

  // Quotation meta
  const [quotationNumber, setQuotationNumber] = useState<string>("");
  const [status, setStatus] = useState<string>("draft");
  const [quotLang, setQuotLang] = useState<"en" | "ar">("en");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [createdAt, setCreatedAt] = useState<string>(new Date().toISOString());

  // Customer
  const [customerName, setCustomerName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [businessType, setBusinessType] = useState("");

  // Items
  const [items, setItems] = useState<LineItem[]>([
    { _key: uid(), product_name: "", product_name_ar: "", unit: "", quantity: 1, unit_price: 0, discount_percent: 0 },
  ]);

  // Terms
  const [validityDays, setValidityDays] = useState(7);
  const [paymentTerms, setPaymentTerms] = useState("");
  const [deliveryTerms, setDeliveryTerms] = useState("");
  const [notes, setNotes] = useState("");

  // Price list
  const [priceListItems, setPriceListItems] = useState<PriceListItem[]>([]);

  // UI state
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printMode, setPrintMode] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showFeedback(type: "success" | "error", message: string) {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ type, message });
    feedbackTimer.current = setTimeout(() => setFeedback(null), 4000);
  }

  // Fetch active price list items for the picker
  useEffect(() => {
    supabase
      .from("price_list")
      .select("*")
      .eq("is_active", true)
      .order("product_name")
      .then(({ data }) => { if (data) setPriceListItems(data); });
  }, []);

  // Load existing quotation
  useEffect(() => {
    if (!quotationId) return;
    setLoadingExisting(true);
    Promise.all([
      supabase.from("quotations").select("*").eq("id", quotationId).single(),
      supabase.from("quotation_items").select("*").eq("quotation_id", quotationId).order("created_at"),
    ]).then(([{ data: q }, { data: qItems }]) => {
      if (q) {
        setQuotationNumber(q.quotation_number);
        setStatus(q.status);
        setQuotLang((q.language as "en" | "ar") ?? "en");
        setCustomerName(q.customer_name);
        setCompanyName(q.company_name ?? "");
        setEmail(q.email ?? "");
        setPhone(q.phone ?? "");
        setCity(q.city ?? "");
        setBusinessType(q.business_type ?? "");
        setValidityDays(q.validity_days);
        setPaymentTerms(q.payment_terms ?? "");
        setDeliveryTerms(q.delivery_terms ?? "");
        setNotes(q.notes ?? "");
        setSavedId(q.id);
        setCreatedAt(q.created_at);
      }
      if (qItems && qItems.length > 0) {
        setItems(qItems.map((qi) => ({
          _key:           uid(),
          id:             qi.id,
          product_id:     qi.product_id,
          inventory_id:   qi.inventory_id,
          product_name:   qi.product_name,
          product_name_ar: qi.product_name_ar ?? undefined,
          description:    qi.description ?? undefined,
          unit:           qi.unit ?? undefined,
          quantity:       qi.quantity,
          unit_price:     qi.unit_price,
          discount_percent: qi.discount_percent,
        })));
      }
      setLoadingExisting(false);
    });
  }, [quotationId]);

  // Prefill from request + generate quotation number for new quotations
  useEffect(() => {
    if (quotationId) return;
    if (fromRequest) {
      setCustomerName(fromRequest.customer_name);
      setCompanyName(fromRequest.company_name ?? "");
      setEmail(fromRequest.email ?? "");
      setPhone(fromRequest.phone ?? "");
      setCity(fromRequest.city ?? "");
      setBusinessType(fromRequest.business_type ?? "");
      if (fromRequest.product_name) {
        setItems([{
          _key: uid(),
          product_name: fromRequest.product_name,
          quantity: typeof fromRequest.quantity === "number" ? fromRequest.quantity : 1,
          unit_price: 0,
          discount_percent: 0,
        }]);
      }
    }
    generateQuotationNumber().then(setQuotationNumber);
  }, []); // run once on mount

  // Derived totals
  const subtotal = items.reduce((sum, item) => sum + lineTotal(item), 0);
  const discountAmount = items.reduce((sum, item) => sum + lineDiscount(item), 0);
  const totalAmount = subtotal;

  // Email content (computed from form state)
  const emailSubject = quotationNumber
    ? buildEmailSubject(quotationNumber)
    : "";
  const emailBody = buildEmailBody(customerName, companyName, quotLang, legalCompanyName(sellerProfile, quotLang));

  // Item handlers
  const addItem = useCallback(() => {
    setItems((prev) => [...prev, { _key: uid(), product_name: "", product_name_ar: "", unit: "", quantity: 1, unit_price: 0, discount_percent: 0 }]);
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i._key !== key));
  }, []);

  function updateItem<K extends keyof LineItem>(key: string, field: K, value: LineItem[K]) {
    setItems((prev) => prev.map((i) => i._key === key ? { ...i, [field]: value } : i));
  }

  function applyPriceListItem(key: string, plId: string) {
    const pl = priceListItems.find((p) => p.id === plId);
    if (!pl) {
      setItems((prev) => prev.map((i) => i._key === key ? { ...i, price_list_id: undefined, product_id: null, inventory_id: null } : i));
      return;
    }
    const name = quotLang === "ar" && pl.product_name_ar ? pl.product_name_ar : pl.product_name;
    const price = pl.b2b_price > 0 ? pl.b2b_price : pl.selling_price;
    setItems((prev) => prev.map((i) =>
      i._key === key ? {
        ...i,
        price_list_id:  plId,
        product_id:     pl.product_id,
        inventory_id:   null,
        product_name:   name,
        product_name_ar: pl.product_name_ar ?? undefined,
        unit:            pl.size_or_unit ?? undefined,
        unit_price:      price,
      } : i
    ));
  }

  // Save
  async function handleSave(nextStatus?: string) {
    if (!quotationNumber) {
      showFeedback("error", t("quotGenerating", lang));
      return;
    }
    if (items.length === 0 || items.every((i) => !i.product_name.trim())) {
      showFeedback("error", t("noItemsError", lang));
      return;
    }

    setSaving(true);

    const now = new Date().toISOString();
    const statusToSave = nextStatus ?? status;
    const payload = {
      quotation_number: quotationNumber,
      request_id: fromRequest?.id ?? (quotationId ? undefined : null),
      customer_name: customerName,
      company_name: companyName || null,
      email: email || null,
      phone: phone || null,
      city: city || null,
      business_type: businessType || null,
      language: quotLang,
      status: statusToSave,
      subtotal,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      currency: "QAR",
      validity_days: validityDays,
      payment_terms: paymentTerms || null,
      delivery_terms: deliveryTerms || null,
      notes: notes || null,
      email_subject: emailSubject || null,
      email_body: emailBody || null,
      updated_at: now,
    };

    let dbId = savedId;

    if (dbId) {
      const { error } = await supabase.from("quotations").update(payload).eq("id", dbId);
      if (error) {
        console.error("[QuotationForm] update error:", error);
        showFeedback("error", t("quotSaveError", lang));
        setSaving(false);
        return;
      }
    } else {
      const { data, error } = await supabase
        .from("quotations")
        .insert({ ...payload, request_id: fromRequest?.id ?? null })
        .select("id, created_at")
        .single();
      if (error) {
        console.error("[QuotationForm] insert error:", error);
        showFeedback("error", t("quotSaveError", lang));
        setSaving(false);
        return;
      }
      dbId = data.id;
      setSavedId(dbId);
      setCreatedAt(data.created_at);
    }

    if (dbId) {
      await supabase.from("quotation_items").delete().eq("quotation_id", dbId);

      const validItems = items.filter((i) => i.product_name.trim());
      if (validItems.length > 0) {
        const { error: itemsError } = await supabase.from("quotation_items").insert(
          validItems.map((item) => ({
            quotation_id:   dbId!,
            product_id: item.product_id ?? null,
            inventory_id: item.inventory_id ?? null,
            product_name:   item.product_name,
            product_name_ar: item.product_name_ar || null,
            description:    item.description || null,
            unit:           item.unit || null,
            quantity:       item.quantity,
            unit_price:     item.unit_price,
            discount_percent: item.discount_percent,
            discount_amount: lineDiscount(item),
            line_total:     lineTotal(item),
          }))
        );
        if (itemsError) {
          console.error("[QuotationForm] items insert error:", itemsError);
        }
      }
    }

    setStatus(statusToSave);
    setSaving(false);
    showFeedback("success", t("quotSaved", lang));

    if (onSaved && dbId) {
      const { data: saved } = await supabase.from("quotations").select("*").eq("id", dbId).single();
      if (saved) onSaved(saved);
    }
  }

  // Copy
  async function handleCopy(value: string, label: string) {
    const ok = await copyToClipboard(value);
    showFeedback(ok ? "success" : "error", ok ? `${label} — ${t("copied", lang)}` : t("copyError", lang));
  }

  const docProps: DocProps = {
    quotationNumber,
    customerName,
    companyName,
    email,
    phone,
    city,
    items,
    subtotal,
    discountAmount,
    total: totalAmount,
    validityDays,
    paymentTerms,
    deliveryTerms,
    notes,
    quotLang,
    createdAt,
  };

  if (loadingExisting) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 size={28} style={{ color: C.action }} className="animate-spin" />
      </div>
    );
  }

  const inputSm: React.CSSProperties = { ...inp, padding: "7px 10px", fontSize: 12 };

  return (
    <>
      <PrintPortal active={printMode} onClose={() => setPrintMode(false)} docProps={docProps} />

      <div className="space-y-6" dir={isRTL ? "rtl" : "ltr"}>
        {/* ── Header bar ── */}
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium shrink-0"
            style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
          >
            <ArrowLeft size={14} /> {t("backToQuotations", lang)}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <FileText size={16} style={{ color: C.brand, flexShrink: 0 }} />
              <h2 className="text-lg font-black truncate" style={{ color: C.text }}>
                {quotationNumber || t("quotGenerating", lang)}
              </h2>
              {savedId && (
                <StatusBadge color={statusBadgeColor(status)}>
                  {t(STATUS_LABEL_KEYS[status] ?? "statusDraft", lang)}
                </StatusBadge>
              )}
              {fromRequest && (
                <span className="text-xs" style={{ color: C.muted }}>
                  {t("fromReqLabel", lang)}: {fromRequest.customer_name}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {/* Status selector */}
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              style={{ ...inputSm, width: "auto" }}
              title={t("changeStatus", lang)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(STATUS_LABEL_KEYS[s] ?? "statusDraft", lang)}
                </option>
              ))}
            </select>

            <button
              onClick={() => handleSave()}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
              style={{ background: C.action, color: "#fff" }}
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
              {t("saveDraft", lang)}
            </button>

            <button
              onClick={() => {
                if (savedId) {
                  setPrintMode(true);
                } else {
                  handleSave().then(() => setPrintMode(true));
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold"
              style={{ background: C.goldDim, color: C.goldHi, border: `1px solid ${C.goldBorder}` }}
            >
              <Printer size={13} /> {t("printQuotation", lang)}
            </button>
          </div>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm"
            style={
              feedback.type === "success"
                ? { background: "#22C55E12", color: C.success, border: "1px solid rgba(47,179,68,0.20)" }
                : { background: "rgba(214,57,57,0.06)", color: C.danger, border: "1px solid rgba(214,57,57,0.20)" }
            }
          >
            {feedback.type === "success" ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
            {feedback.message}
          </div>
        )}

        {/* ── Customer Details ── */}
        <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
          <SectionHeader title={t("customerDetails", lang)} className="!mb-3" />
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <LabelEl>{t("fullName", lang)}</LabelEl>
              <input style={inp} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Ahmed Al-Mansoor" />
            </div>
            <div>
              <LabelEl>{t("companyName", lang)}</LabelEl>
              <input style={inp} value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Gulf Chemical Co." />
            </div>
            <div>
              <LabelEl>{t("quotLang", lang)}</LabelEl>
              <select style={inp} value={quotLang} onChange={(e) => setQuotLang(e.target.value as "en" | "ar")}>
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </div>
            <div>
              <LabelEl>{t("email", lang)}</LabelEl>
              <input style={inp} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ahmed@example.com" />
            </div>
            <div>
              <LabelEl>{t("phone", lang)}</LabelEl>
              <input style={inp} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+974 XXXX XXXX" />
            </div>
            <div>
              <LabelEl>{t("city", lang)}</LabelEl>
              <input style={inp} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Doha" />
            </div>
          </div>
          {businessType && (
            <div className="sm:w-1/3">
              <LabelEl>{t("businessType", lang)}</LabelEl>
              <input style={inp} value={businessType} onChange={(e) => setBusinessType(e.target.value)} />
            </div>
          )}
        </div>

        {/* ── Quotation Items ── */}
        <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
          <div className="flex items-center justify-between">
            <SectionHeader title={t("quotItems", lang)} className="!mb-0" />
            <button
              onClick={addItem}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}
            >
              <Plus size={12} /> {t("addLine", lang)}
            </button>
          </div>

          {/* Items table */}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${C.border}` }}>
                  <th style={{ padding: "8px 6px", textAlign: "left", color: C.mutedDim, fontWeight: 600, width: 32 }}>#</th>
                  <th style={{ padding: "8px 6px", textAlign: "left", color: C.mutedDim, fontWeight: 600 }}>
                    {t("name", lang)}
                  </th>
                  <th style={{ padding: "8px 6px", textAlign: "center", color: C.mutedDim, fontWeight: 600, width: 72 }}>
                    {t("quotUnit", lang)}
                  </th>
                  <th style={{ padding: "8px 6px", textAlign: "center", color: C.mutedDim, fontWeight: 600, width: 72 }}>
                    {t("qty", lang)}
                  </th>
                  <th style={{ padding: "8px 6px", textAlign: "center", color: C.mutedDim, fontWeight: 600, width: 130 }}>
                    {t("unitPriceQAR", lang)}
                  </th>
                  <th style={{ padding: "8px 6px", textAlign: "center", color: C.mutedDim, fontWeight: 600, width: 80 }}>
                    {t("discPct", lang)}
                  </th>
                  <th style={{ padding: "8px 6px", textAlign: "right", color: C.mutedDim, fontWeight: 600, width: 130 }}>
                    {t("lineTotLabel", lang)}
                  </th>
                  <th style={{ width: 36 }} />
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={item._key} style={{ borderBottom: `1px solid ${C.border}` }}>
                    <td style={{ padding: "8px 6px", color: C.mutedDim, textAlign: "left" }}>{i + 1}</td>
                    <td style={{ padding: "8px 6px" }}>
                      {priceListItems.length > 0 && (
                        <select
                          style={{ ...inputSm, minWidth: 180, marginBottom: 4, color: item.price_list_id ? C.text : C.mutedDim }}
                          value={item.price_list_id ?? ""}
                          onChange={(e) => applyPriceListItem(item._key, e.target.value)}
                        >
                          <option value="">{lang === "ar" ? "— اختر من قائمة الأسعار —" : "— Pick from Price List —"}</option>
                          {priceListItems.map((pl) => (
                            <option key={pl.id} value={pl.id}>
                              {quotLang === "ar" && pl.product_name_ar ? pl.product_name_ar : pl.product_name}
                              {pl.size_or_unit ? ` (${pl.size_or_unit})` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        style={{ ...inputSm, minWidth: 180 }}
                        value={item.product_name}
                        onChange={(e) => updateItem(item._key, "product_name", e.target.value)}
                        placeholder={lang === "ar" ? "اسم المنتج" : "Product name"}
                      />
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "center" }}>
                      <input
                        style={{ ...inputSm, textAlign: "center", width: 60 }}
                        value={item.unit ?? ""}
                        onChange={(e) => updateItem(item._key, "unit", e.target.value)}
                        placeholder={lang === "ar" ? "قطعة" : "pcs"}
                      />
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "center" }}>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        style={{ ...inputSm, textAlign: "center", width: 64 }}
                        value={item.quantity}
                        onChange={(e) => updateItem(item._key, "quantity", parseFloat(e.target.value) || 0)}
                      />
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "center" }}>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        style={{ ...inputSm, textAlign: "right", width: 110 }}
                        value={item.unit_price}
                        onChange={(e) => updateItem(item._key, "unit_price", parseFloat(e.target.value) || 0)}
                      />
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "center" }}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        style={{ ...inputSm, textAlign: "center", width: 68 }}
                        value={item.discount_percent}
                        onChange={(e) => updateItem(item._key, "discount_percent", parseFloat(e.target.value) || 0)}
                      />
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "right", fontWeight: 600, color: C.text, fontVariantNumeric: "tabular-nums" }}>
                      {fmtQAR(lineTotal(item))}
                    </td>
                    <td style={{ padding: "8px 2px" }}>
                      <button
                        onClick={() => removeItem(item._key)}
                        title={t("removeLine", lang)}
                        className="flex items-center justify-center w-7 h-7 rounded transition-colors"
                        style={{ color: C.muted, border: `1px solid ${C.border}` }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = C.danger; e.currentTarget.style.borderColor = C.danger + "44"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = C.muted; e.currentTarget.style.borderColor = C.border; }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="flex justify-end">
            <div style={{ width: 300, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
              <div className="flex justify-between items-center py-1.5 text-sm" style={{ color: C.muted }}>
                <span>{t("subtotalLabel", lang)}</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtQAR(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between items-center py-1.5 text-sm" style={{ color: C.danger }}>
                  <span>{t("discountAmtLabel", lang)}</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>−{fmtQAR(discountAmount)}</span>
                </div>
              )}
              <div
                className="flex justify-between items-center py-2 text-base font-bold mt-1"
                style={{ color: C.brand, borderTop: `2px solid ${C.goldBorder}` }}
              >
                <span>{t("totalQAR", lang)}</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtQAR(totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Terms & Conditions ── */}
        <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
          <SectionHeader title={t("quotTerms", lang)} className="!mb-3" />
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <LabelEl>{t("validityDaysLabel", lang)}</LabelEl>
              <input
                type="number"
                min={1}
                style={inp}
                value={validityDays}
                onChange={(e) => setValidityDays(parseInt(e.target.value) || 7)}
              />
            </div>
            <div>
              <LabelEl>{t("paymentTermsLabel", lang)}</LabelEl>
              <input
                style={inp}
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                placeholder={lang === "ar" ? "مثال: دفع فوري" : "e.g. 50% advance, 50% on delivery"}
              />
            </div>
            <div>
              <LabelEl>{t("deliveryTermsLabel", lang)}</LabelEl>
              <input
                style={inp}
                value={deliveryTerms}
                onChange={(e) => setDeliveryTerms(e.target.value)}
                placeholder={lang === "ar" ? "مثال: 7–14 يوم" : "e.g. 7–14 business days"}
              />
            </div>
          </div>
          <div>
            <LabelEl>{t("notes", lang)}</LabelEl>
            <textarea
              style={{ ...inp, height: 80, resize: "vertical" }}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={lang === "ar" ? "أي ملاحظات إضافية للعميل…" : "Any additional notes for the customer…"}
            />
          </div>
        </div>

        {/* ── Email Draft ── */}
        <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
          <SectionHeader title={t("emailDraft", lang)} className="!mb-3" />

          {/* Subject */}
          <div>
            <LabelEl>{t("emailSubjectLabel", lang)}</LabelEl>
            <div className="flex gap-2">
              <input style={{ ...inp, flex: 1 }} value={emailSubject} readOnly />
              <button
                onClick={() => handleCopy(emailSubject, t("emailSubjectLabel", lang))}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium shrink-0"
                style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
              >
                <Copy size={12} /> {t("copySubject", lang)}
              </button>
            </div>
          </div>

          {/* Body */}
          <div>
            <LabelEl>{t("emailBodyLabel", lang)}</LabelEl>
            <div className="flex gap-2 items-start">
              <textarea
                style={{ ...inp, height: 180, resize: "vertical", flex: 1, lineHeight: 1.7, fontFamily: "monospace", fontSize: 12 }}
                value={emailBody}
                readOnly
                dir={quotLang === "ar" ? "rtl" : "ltr"}
              />
              <button
                onClick={() => handleCopy(emailBody, t("emailBodyLabel", lang))}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium shrink-0"
                style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
              >
                <Copy size={12} /> {t("copyBody", lang)}
              </button>
            </div>
          </div>
        </div>

        {/* ── Bottom actions ── */}
        <div className="flex items-center gap-3 flex-wrap pb-4">
          <button
            onClick={() => handleSave()}
            disabled={saving}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={{ background: C.action, color: "#fff" }}
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
            {t("saveDraft", lang)}
          </button>
          <button
            onClick={() => {
              if (savedId) {
                setPrintMode(true);
              } else {
                handleSave().then(() => setPrintMode(true));
              }
            }}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold"
            style={{ background: C.goldDim, color: C.goldHi, border: `1px solid ${C.goldBorder}` }}
          >
            <Printer size={13} /> {t("printQuotation", lang)}
          </button>
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium"
            style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
          >
            {t("cancel", lang)}
          </button>
        </div>
      </div>
    </>
  );
}
