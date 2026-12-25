import { useEffect, useState, useCallback } from "react";
import {
  FileText, Plus, Printer, Trash2, Send, CheckCircle, XCircle,
  RotateCcw, Clock, ArrowRightCircle, Loader2, AlertCircle,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Quotation } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t, T } from "@/components/admin/i18n";
import { PageHeader } from "@/components/admin/SectionHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import type { BadgeColor } from "@/components/admin/StatusBadge";
import { LoadingState, EmptyState } from "@/components/admin/AdminTable";
import { Toolbar } from "@/components/admin/Toolbar";
import { inputStyle } from "@/components/admin/formControls";

interface QuotationsTabProps {
  lang: Lang;
  onCreateNew: () => void;
  onOpen: (quotation: Quotation) => void;
  onNavigateToFinance?: () => void;
}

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

function quotStatusBadgeColor(status: string): BadgeColor {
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

function quotStatusLabel(status: string, lang: Lang): string {
  return t(STATUS_LABEL_KEYS[status] ?? "statusDraft", lang);
}

function fmtQAR(v: number): string {
  return `QAR ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Quick actions available per status
type QuickAction = {
  key: string;
  labelKey: keyof typeof T;
  newStatus: string;
  icon: React.ReactNode;
  variant: "primary" | "success" | "danger" | "muted";
};

function getQuickActions(status: string): QuickAction[] {
  const send:     QuickAction = { key: "send",      labelKey: "quotActionSend",      newStatus: "sent",      icon: <Send size={10} />,            variant: "muted" };
  const approve:  QuickAction = { key: "approve",   labelKey: "quotActionApprove",   newStatus: "approved",  icon: <CheckCircle size={10} />,      variant: "success" };
  const followup: QuickAction = { key: "followup",  labelKey: "quotActionFollowUp",  newStatus: "follow_up", icon: <Clock size={10} />,             variant: "muted" };
  const reject:   QuickAction = { key: "reject",    labelKey: "quotActionReject",    newStatus: "rejected",  icon: <XCircle size={10} />,           variant: "danger" };
  const cancel:   QuickAction = { key: "cancel",    labelKey: "quotActionCancel",    newStatus: "cancelled", icon: <XCircle size={10} />,           variant: "danger" };
  const revise:   QuickAction = { key: "revise",    labelKey: "quotActionRevise",    newStatus: "revised",   icon: <RotateCcw size={10} />,         variant: "primary" };

  switch (status) {
    case "draft":
    case "generated": return [send, cancel];
    case "sent":       return [approve, followup, reject];
    case "follow_up":  return [approve, reject, cancel];
    case "revised":    return [send, approve, reject];
    case "approved":
    case "accepted":   return [cancel];
    case "rejected":
    case "expired":    return [revise];
    default:           return [];
  }
}

async function generateInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const { data } = await supabase
    .from("sales_invoices")
    .select("invoice_number")
    .ilike("invoice_number", `INV-${year}-%`)
    .order("invoice_number", { ascending: false })
    .limit(1);
  const last = data?.[0]?.invoice_number ?? "";
  const match = last.match(/INV-\d{4}-(\d+)/);
  const seq = match ? parseInt(match[1], 10) + 1 : 1;
  return `INV-${year}-${String(seq).padStart(3, "0")}`;
}

export function QuotationsTab({ lang, onCreateNew, onOpen, onNavigateToFinance }: QuotationsTabProps) {
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string; invoiceNum?: string } | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const inp = inputStyle();

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("quotations")
      .select("*")
      .order("created_at", { ascending: false });
    setQuotations(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  function showFeedback(type: "success" | "error", message: string, invoiceNum?: string) {
    setFeedback({ type, message, invoiceNum });
    if (type === "error") setTimeout(() => setFeedback(null), 5000);
  }

  async function handleStatusChange(q: Quotation, newStatus: string) {
    setUpdatingId(q.id);
    const { data, error } = await supabase
      .from("quotations")
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq("id", q.id)
      .select("id")
      .single();
    setUpdatingId(null);
    if (error || !data) {
      showFeedback("error", lang === "ar" ? "فشل تغيير الحالة." : "Failed to update status.");
    } else {
      setQuotations((prev) => prev.map((x) => x.id === q.id ? { ...x, status: newStatus } : x));
      // Mandatory activity log (fire-and-forget)
      supabase.auth.getUser().then(({ data: { user } }) => {
        supabase.from("activity_log").insert({
          admin_user_id: user?.id ?? null,
          admin_email:   user?.email ?? null,
          action:        "quotation_status_change",
          entity_type:   "quotation",
          entity_id:     q.id,
          description:   `Quotation ${q.quotation_number}: ${q.status} → ${newStatus}`,
          metadata:      { quotation_number: q.quotation_number, old_status: q.status, new_status: newStatus },
        });
      });
    }
  }

  async function handleConvertToInvoice(q: Quotation) {
    setConvertingId(q.id);
    try {
      // Guard: prevent duplicate conversion
      const { data: existingInv } = await supabase
        .from("sales_invoices")
        .select("invoice_number")
        .eq("quotation_id", q.id)
        .neq("status", "cancelled")
        .maybeSingle();
      if (existingInv) {
        showFeedback("error", t("finInvoiceAlreadyConverted", lang));
        setConvertingId(null);
        return;
      }

      const [{ data: qItems }, invoiceNumber] = await Promise.all([
        supabase
          .from("quotation_items")
          .select("*")
          .eq("quotation_id", q.id)
          .order("created_at"),
        generateInvoiceNumber(),
      ]);

      const { data: inv, error: invErr } = await supabase
        .from("sales_invoices")
        .insert({
          invoice_number:  invoiceNumber,
          invoice_date:    new Date().toISOString().slice(0, 10),
          customer_name:   q.customer_name,
          company_name:    q.company_name,
          email:           q.email,
          phone:           q.phone,
          city:            q.city,
          quotation_id:    q.id,
          language:        q.language,
          status:          "draft",
          currency:        q.currency,
          subtotal:        q.subtotal,
          discount_amount: q.discount_amount,
          total_amount:    q.total_amount,
          payment_terms:   q.payment_terms,
          delivery_terms:  q.delivery_terms,
        })
        .select("id")
        .single();

      if (invErr || !inv) throw invErr ?? new Error("no invoice id");

      if (qItems && qItems.length > 0) {
        await supabase.from("sales_invoice_items").insert(
          qItems.map((qi) => ({
            invoice_id:      inv.id,
            product_id:      qi.product_id ?? null,
            product_name:    qi.product_name,
            product_name_ar: qi.product_name_ar ?? null,
            description:     qi.description ?? null,
            unit:            qi.unit ?? null,
            inventory_id:    qi.inventory_id ?? null,
            quantity:        qi.quantity,
            unit_price:      qi.unit_price,
            discount_percent: qi.discount_percent,
            discount_amount: qi.discount_amount,
            line_total:      qi.line_total,
          }))
        );
      }

      await supabase
        .from("quotations")
        .update({ status: "converted", updated_at: new Date().toISOString() })
        .eq("id", q.id);

      setQuotations((prev) => prev.map((x) => x.id === q.id ? { ...x, status: "converted" } : x));
      showFeedback("success", `${t("quotConvertSuccess", lang)}: ${invoiceNumber}`, invoiceNumber);
    } catch (err) {
      console.error("[QuotationsTab] convert error:", err);
      showFeedback("error", t("quotConvertError", lang));
    } finally {
      setConvertingId(null);
    }
  }

  async function handleDelete(q: Quotation) {
    if (!window.confirm(t("confirmDelQuot", lang))) return;
    const { error } = await supabase.from("quotations").delete().eq("id", q.id);
    if (error) {
      showFeedback("error", t("quotDeleteError", lang));
      return;
    }
    setQuotations((prev) => prev.filter((x) => x.id !== q.id));
    showFeedback("success", t("quotDeleted", lang));
  }

  const counts = {
    all:      quotations.length,
    draft:    quotations.filter((q) => ["draft", "generated"].includes(q.status)).length,
    sent:     quotations.filter((q) => ["sent", "follow_up"].includes(q.status)).length,
    approved: quotations.filter((q) => ["approved", "accepted"].includes(q.status)).length,
    converted: quotations.filter((q) => q.status === "converted").length,
  };

  const approvedValue = quotations
    .filter((q) => ["approved", "accepted"].includes(q.status))
    .reduce((sum, q) => sum + (q.total_amount ?? 0), 0);

  const filtered = quotations.filter((q) => {
    if (statusFilter !== "all" && q.status !== statusFilter) return false;
    if (search) {
      const needle = search.toLowerCase();
      return [q.quotation_number, q.customer_name, q.company_name].some(
        (v) => (v ?? "").toLowerCase().includes(needle)
      );
    }
    return true;
  });

  const statusOptions = [
    { value: "all",       label: t("allQuotStatuses", lang) },
    { value: "draft",     label: t("statusDraft", lang) },
    { value: "sent",      label: t("statusSent", lang) },
    { value: "follow_up", label: t("statusFollowUp", lang) },
    { value: "revised",   label: t("statusRevised", lang) },
    { value: "approved",  label: t("statusApproved", lang) },
    { value: "rejected",  label: t("statusRejected", lang) },
    { value: "cancelled", label: t("statusCancelled", lang) },
    { value: "converted", label: t("statusConverted", lang) },
  ];

  function actionBtnStyle(variant: QuickAction["variant"]): React.CSSProperties {
    switch (variant) {
      case "success": return { background: C.success + "15", color: C.success, border: `1px solid ${C.success}33` };
      case "danger":  return { background: C.danger  + "15", color: C.danger,  border: `1px solid ${C.danger}33` };
      case "primary": return { background: C.actionDim,       color: C.action,  border: `1px solid ${C.action}44` };
      default:        return { background: C.surface2,        color: C.muted,   border: `1px solid ${C.border}` };
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        pretitle={lang === "ar" ? "المبيعات" : "Sales"}
        title={t("quotations", lang)}
        actions={
          <button
            onClick={onCreateNew}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
            style={{ background: C.goldDim, color: C.goldHi, border: `1px solid ${C.goldBorder}` }}
          >
            <Plus size={14} /> {t("newQuotation", lang)}
          </button>
        }
      />

      {!loading && quotations.length > 0 && (
        <div
          className="grid rounded-lg overflow-hidden"
          style={{
            gridTemplateColumns: "repeat(5, minmax(0,1fr))",
            background: C.surface,
            border: `1px solid ${C.border}`,
            boxShadow: C.shadow,
          }}
        >
          {[
            { label: t("totalQuotations", lang),  value: counts.all,              color: C.text },
            { label: t("statusDraft", lang),       value: counts.draft,            color: C.muted },
            { label: t("statusSent", lang),        value: counts.sent,             color: C.info },
            { label: t("statusApproved", lang),    value: counts.approved,         color: C.success },
            { label: t("acceptedValue", lang),     value: fmtQAR(approvedValue),   color: C.brand },
          ].map((s, i) => (
            <div
              key={s.label}
              className="px-3 py-3 text-center"
              style={{ borderInlineEnd: i < 4 ? `1px solid ${C.borderLight}` : "none" }}
            >
              <p className="text-[18px] font-bold tabular-nums leading-none mb-1" style={{ color: s.color }}>{s.value}</p>
              <p className="text-[10px] uppercase tracking-[0.4px] font-medium" style={{ color: C.mutedDim }}>{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {feedback && (
        <div
          className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-sm flex-wrap"
          style={
            feedback.type === "success"
              ? { background: "rgba(47,179,68,0.06)", color: C.success, border: "1px solid rgba(47,179,68,0.20)" }
              : { background: "rgba(214,57,57,0.06)", color: C.danger,  border: "1px solid rgba(214,57,57,0.20)" }
          }
        >
          {feedback.type === "success" ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
          <span>{feedback.message}</span>
          {feedback.invoiceNum && onNavigateToFinance && (
            <button
              onClick={() => { setFeedback(null); onNavigateToFinance(); }}
              className="ml-2 underline font-semibold text-xs"
              style={{ color: C.success }}
            >
              {t("quotViewInFinance", lang)} →
            </button>
          )}
          <button onClick={() => setFeedback(null)} className="ml-auto" style={{ color: "currentColor", opacity: 0.6 }}>
            <XCircle size={13} />
          </button>
        </div>
      )}

      <Toolbar>
        <input
          style={{ ...inp, flex: 1, minWidth: 200 }}
          placeholder={t("searchQuotPlaceholder", lang)}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          style={{ ...inp, width: "auto" }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </Toolbar>

      {loading ? (
        <LoadingState />
      ) : quotations.length === 0 ? (
        <EmptyState message={t("noQuotationsYet", lang)} />
      ) : filtered.length === 0 ? (
        <EmptyState message={t("noResultsFound", lang)} />
      ) : (
        <div className="space-y-2">
          {/* Desktop table header */}
          <div
            className="hidden sm:grid text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-lg"
            style={{
              gridTemplateColumns: "1fr 1.2fr 130px 110px 80px 1fr",
              color: C.mutedDim,
              background: C.surface2,
              border: `1px solid ${C.border}`,
            }}
          >
            <span>{t("quotationNo", lang)}</span>
            <span>{lang === "ar" ? "العميل / الشركة" : "Customer / Company"}</span>
            <span className="text-right">{t("totalQAR", lang)}</span>
            <span className="text-center">{t("status", lang)}</span>
            <span>{lang === "ar" ? "التاريخ" : "Date"}</span>
            <span>{lang === "ar" ? "الإجراءات" : "Actions"}</span>
          </div>

          {filtered.map((q) => {
            const quickActions = getQuickActions(q.status);
            const isUpdating  = updatingId === q.id;
            const isConverting = convertingId === q.id;
            const canConvert  = ["approved", "accepted"].includes(q.status);
            const isFinal     = ["cancelled", "converted", "rejected"].includes(q.status);

            return (
              <div
                key={q.id}
                className="rounded-lg"
                style={{ background: C.surface, border: `1px solid ${C.border}` }}
              >
                {/* Desktop row */}
                <div
                  className="hidden sm:grid items-center gap-3 px-4 py-3.5"
                  style={{ gridTemplateColumns: "1fr 1.2fr 130px 110px 80px 1fr" }}
                >
                  {/* Quotation number */}
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText size={13} style={{ color: C.brand, flexShrink: 0 }} />
                    <span className="text-xs font-mono font-semibold truncate" style={{ color: C.text }}>
                      {q.quotation_number}
                    </span>
                    {q.request_id && (
                      <span
                        className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider"
                        style={{ background: C.actionDim, color: C.action }}
                      >
                        {t("linkedToRequest", lang)}
                      </span>
                    )}
                  </div>

                  {/* Customer */}
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: C.text }}>{q.customer_name}</p>
                    {q.company_name && (
                      <p className="text-xs truncate" style={{ color: C.muted }}>{q.company_name}</p>
                    )}
                  </div>

                  {/* Total */}
                  <div className="text-right">
                    <p className="text-sm font-bold" style={{ color: C.brand, fontVariantNumeric: "tabular-nums" }}>
                      {fmtQAR(q.total_amount)}
                    </p>
                  </div>

                  {/* Status */}
                  <div className="flex justify-center">
                    <StatusBadge color={quotStatusBadgeColor(q.status)}>
                      {quotStatusLabel(q.status, lang)}
                    </StatusBadge>
                  </div>

                  {/* Date */}
                  <div>
                    <p className="text-xs" style={{ color: C.muted }}>
                      {new Date(q.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 flex-wrap">
                    {/* Edit */}
                    <button
                      onClick={() => onOpen(q)}
                      title={t("openQuotation", lang)}
                      className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold"
                      style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}
                    >
                      <FileText size={10} /> {t("openQuotation", lang)}
                    </button>

                    {/* Convert to Invoice */}
                    {canConvert && (
                      <button
                        onClick={() => handleConvertToInvoice(q)}
                        disabled={isConverting}
                        title={t("quotConvertToInvoice", lang)}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold disabled:opacity-60"
                        style={{ background: C.success + "18", color: C.success, border: `1px solid ${C.success}44` }}
                      >
                        {isConverting
                          ? <Loader2 size={10} className="animate-spin" />
                          : <ArrowRightCircle size={10} />}
                        {t("quotConvertToInvoice", lang)}
                      </button>
                    )}

                    {/* Quick status actions */}
                    {!isFinal && quickActions.map((action) => (
                      <button
                        key={action.key}
                        onClick={() => handleStatusChange(q, action.newStatus)}
                        disabled={isUpdating}
                        title={t(action.labelKey, lang)}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium disabled:opacity-60"
                        style={actionBtnStyle(action.variant)}
                      >
                        {isUpdating ? <Loader2 size={10} className="animate-spin" /> : action.icon}
                        {t(action.labelKey, lang)}
                      </button>
                    ))}

                    {/* Print */}
                    <button
                      onClick={() => onOpen(q)}
                      title={lang === "ar" ? "طباعة" : "Print"}
                      className="flex items-center justify-center w-6 h-6 rounded shrink-0"
                      style={{ color: C.muted, border: `1px solid ${C.border}` }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = C.brand; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = C.muted; }}
                    >
                      <Printer size={11} />
                    </button>

                    {/* Delete */}
                    {!isFinal && (
                      <button
                        onClick={() => handleDelete(q)}
                        title={t("deleteQuotation", lang)}
                        className="flex items-center justify-center w-6 h-6 rounded transition-colors shrink-0"
                        style={{ color: C.muted, border: `1px solid ${C.border}` }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = C.danger; e.currentTarget.style.borderColor = `${C.danger}44`; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = C.muted; e.currentTarget.style.borderColor = C.border; }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Mobile card */}
                <div className="sm:hidden p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <FileText size={12} style={{ color: C.brand, flexShrink: 0 }} />
                        <span className="text-xs font-mono font-bold truncate" style={{ color: C.text }}>
                          {q.quotation_number}
                        </span>
                      </div>
                      <p className="text-sm font-medium" style={{ color: C.text }}>{q.customer_name}</p>
                      {q.company_name && <p className="text-xs" style={{ color: C.muted }}>{q.company_name}</p>}
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="text-sm font-bold" style={{ color: C.brand, fontVariantNumeric: "tabular-nums" }}>
                        {fmtQAR(q.total_amount)}
                      </p>
                      <StatusBadge color={quotStatusBadgeColor(q.status)}>
                        {quotStatusLabel(q.status, lang)}
                      </StatusBadge>
                    </div>
                  </div>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs" style={{ color: C.mutedDim }}>
                      {new Date(q.created_at).toLocaleDateString()}
                    </span>
                    <div className="flex gap-1.5 flex-wrap">
                      <button
                        onClick={() => onOpen(q)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold"
                        style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}
                      >
                        <FileText size={11} /> {t("openQuotation", lang)}
                      </button>
                      {canConvert && (
                        <button
                          onClick={() => handleConvertToInvoice(q)}
                          disabled={isConverting}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold disabled:opacity-60"
                          style={{ background: C.success + "18", color: C.success, border: `1px solid ${C.success}44` }}
                        >
                          {isConverting ? <Loader2 size={11} className="animate-spin" /> : <ArrowRightCircle size={11} />}
                          {t("quotConvertToInvoice", lang)}
                        </button>
                      )}
                      {!isFinal && (
                        <button
                          onClick={() => handleDelete(q)}
                          className="flex items-center justify-center w-7 h-7 rounded"
                          style={{ color: C.muted, border: `1px solid ${C.border}` }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  {/* Mobile quick actions */}
                  {!isFinal && quickActions.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap">
                      {quickActions.map((action) => (
                        <button
                          key={action.key}
                          onClick={() => handleStatusChange(q, action.newStatus)}
                          disabled={isUpdating}
                          className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium disabled:opacity-60"
                          style={actionBtnStyle(action.variant)}
                        >
                          {isUpdating ? <Loader2 size={10} className="animate-spin" /> : action.icon}
                          {t(action.labelKey, lang)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
