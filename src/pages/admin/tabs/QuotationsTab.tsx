import { useEffect, useState, useCallback } from "react";
import {
  FileText, Plus, Printer, Trash2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Quotation } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import type { BadgeColor } from "@/components/admin/StatusBadge";
import { LoadingState, EmptyState } from "@/components/admin/AdminTable";
import { Toolbar } from "@/components/admin/Toolbar";
import { inputStyle } from "@/components/admin/formControls";

interface QuotationsTabProps {
  lang: Lang;
  onCreateNew: () => void;
  onOpen: (quotation: Quotation) => void;
}

const STATUS_LABEL_KEYS = {
  draft:     "statusDraft",
  generated: "statusGenerated",
  sent:      "statusSent",
  accepted:  "statusAccepted",
  rejected:  "statusRejected",
  expired:   "statusExpired",
} as const;

function quotStatusBadgeColor(status: string): BadgeColor {
  switch (status) {
    case "accepted":  return "green";
    case "sent":
    case "generated": return "blue";
    case "rejected":  return "red";
    case "expired":   return "yellow";
    default:          return "gray";
  }
}

function quotStatusLabel(status: string, lang: Lang): string {
  const key = STATUS_LABEL_KEYS[status as keyof typeof STATUS_LABEL_KEYS] ?? "statusDraft";
  return t(key, lang);
}

function fmtQAR(v: number): string {
  return `QAR ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function QuotationsTab({ lang, onCreateNew, onOpen }: QuotationsTabProps) {
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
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

  function showFeedback(type: "success" | "error", message: string) {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 3500);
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
    draft:    quotations.filter((q) => q.status === "draft").length,
    sent:     quotations.filter((q) => q.status === "sent").length,
    accepted: quotations.filter((q) => q.status === "accepted").length,
    rejected: quotations.filter((q) => q.status === "rejected").length,
  };

  const acceptedValue = quotations
    .filter((q) => q.status === "accepted")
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
    { value: "generated", label: t("statusGenerated", lang) },
    { value: "sent",      label: t("statusSent", lang) },
    { value: "accepted",  label: t("statusAccepted", lang) },
    { value: "rejected",  label: t("statusRejected", lang) },
    { value: "expired",   label: t("statusExpired", lang) },
  ];

  return (
    <div className="space-y-4">
      <SectionHeader
        title={t("quotations", lang)}
        count={filtered.length}
        icon={<FileText size={15} />}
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
            { label: t("statusAccepted", lang),    value: counts.accepted,         color: C.success },
            { label: t("acceptedValue", lang),     value: fmtQAR(acceptedValue),   color: C.brand },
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
          className="px-4 py-2.5 rounded-lg text-sm"
          style={
            feedback.type === "success"
              ? { background: "rgba(47,179,68,0.06)", color: C.success, border: "1px solid rgba(47,179,68,0.20)" }
              : { background: "rgba(214,57,57,0.06)", color: C.danger, border: "1px solid rgba(214,57,57,0.20)" }
          }
        >
          {feedback.message}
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
              gridTemplateColumns: "1fr 1.2fr 140px 110px 90px 96px",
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
            <span />
          </div>

          {filtered.map((q) => (
            <div
              key={q.id}
              className="rounded-lg"
              style={{ background: C.surface, border: `1px solid ${C.border}` }}
            >
              {/* Desktop row */}
              <div
                className="hidden sm:grid items-center gap-3 px-4 py-3.5"
                style={{ gridTemplateColumns: "1fr 1.2fr 140px 110px 90px 96px" }}
              >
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
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate" style={{ color: C.text }}>{q.customer_name}</p>
                  {q.company_name && (
                    <p className="text-xs truncate" style={{ color: C.muted }}>{q.company_name}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold" style={{ color: C.brand, fontVariantNumeric: "tabular-nums" }}>
                    {fmtQAR(q.total_amount)}
                  </p>
                </div>
                <div className="flex justify-center">
                  <StatusBadge color={quotStatusBadgeColor(q.status)}>
                    {quotStatusLabel(q.status, lang)}
                  </StatusBadge>
                </div>
                <div>
                  <p className="text-xs" style={{ color: C.muted }}>
                    {new Date(q.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 justify-end">
                  <button
                    onClick={() => onOpen(q)}
                    title={t("openQuotation", lang)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold"
                    style={{ background: C.actionDim, color: C.actionHi, border: `1px solid ${C.action}44` }}
                  >
                    <FileText size={11} /> {t("openQuotation", lang)}
                  </button>
                  <button
                    onClick={() => onOpen(q)}
                    title={lang === "ar" ? "طباعة" : "Print"}
                    className="flex items-center justify-center w-7 h-7 rounded"
                    style={{ color: C.muted, border: `1px solid ${C.border}` }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = C.brand; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = C.muted; }}
                  >
                    <Printer size={12} />
                  </button>
                  <button
                    onClick={() => handleDelete(q)}
                    title={t("deleteQuotation", lang)}
                    className="flex items-center justify-center w-7 h-7 rounded transition-colors"
                    style={{ color: C.muted, border: `1px solid ${C.border}` }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = C.danger; e.currentTarget.style.borderColor = `${C.danger}44`; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = C.muted; e.currentTarget.style.borderColor = C.border; }}
                  >
                    <Trash2 size={12} />
                  </button>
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
                <div className="flex items-center justify-between">
                  <span className="text-xs" style={{ color: C.mutedDim }}>
                    {new Date(q.created_at).toLocaleDateString()}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => onOpen(q)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold"
                      style={{ background: C.actionDim, color: C.actionHi, border: `1px solid ${C.action}44` }}
                    >
                      <FileText size={11} /> {t("openQuotation", lang)}
                    </button>
                    <button
                      onClick={() => handleDelete(q)}
                      className="flex items-center justify-center w-7 h-7 rounded"
                      style={{ color: C.muted, border: `1px solid ${C.border}` }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
