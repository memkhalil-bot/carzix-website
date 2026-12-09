import { useEffect, useState, useCallback, useRef } from "react";
import type { ReactNode, CSSProperties } from "react";
import { Check, X, ChevronDown, Download, Calendar, AlertCircle, ClipboardList, Copy, Mail, MessageCircle, FileText, Trash2, Users2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { ProductRequest } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { EmptyState, LoadingState, ErrorState } from "@/components/admin/AdminTable";
import { PageHeader } from "@/components/admin/SectionHeader";
import { Toolbar, ToolbarChip } from "@/components/admin/Toolbar";
import { inputStyle } from "@/components/admin/formControls";
import { normalizedRequestStatus, statusBadgeColor } from "../requestStatus";
import { isDueToday, isOverdue, hasNoFollowUp, matchesFollowUpFilter } from "../followUp";
import type { FollowUpFilter } from "../followUp";
import { SalesDetailsModal } from "./SalesDetailsModal";

function toWhatsAppLink(phone: string): string {
  return `https://wa.me/${phone.replace(/[^\d]/g, "")}`;
}

async function copyToClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // fall through to legacy fallback below
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

function FieldActionButton({ onClick, label, color, children }: { onClick: () => void; label: string; color?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={label}
      aria-label={label}
      className="inline-flex items-center justify-center w-6 h-6 rounded shrink-0 transition-colors"
      style={{ color: color ?? C.muted, background: C.surface2, border: `1px solid ${C.border}` }}
    >
      {children}
    </button>
  );
}

function CopyableField({
  label,
  value,
  copyLabel,
  onCopy,
  valueColor,
  extraActions,
}: {
  label: string;
  value: string;
  copyLabel: string;
  onCopy: () => void;
  valueColor?: string;
  extraActions?: ReactNode;
}) {
  return (
    <div>
      <p className="text-xs mb-1" style={{ color: C.muted }}>{label}</p>
      <div className="flex items-center gap-1.5 flex-wrap">
        <p className="text-sm break-all" style={{ color: valueColor ?? C.text, userSelect: "text" }}>{value}</p>
        <FieldActionButton onClick={onCopy} label={copyLabel}>
          <Copy size={12} />
        </FieldActionButton>
        {extraActions}
      </div>
    </div>
  );
}

function csvEscape(value: unknown): string {
  const s = value == null ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_COLUMNS: { key: keyof ProductRequest; header: string }[] = [
  { key: "created_at",   header: "created_at" },
  { key: "status",       header: "status" },
  { key: "customer_name", header: "customer_name" },
  { key: "company_name", header: "company_name" },
  { key: "business_type", header: "business_type" },
  { key: "city",          header: "city" },
  { key: "email",         header: "email" },
  { key: "phone",         header: "phone" },
  { key: "product_name",  header: "product_name" },
  { key: "quantity",      header: "quantity" },
  { key: "notes",         header: "notes" },
  { key: "internal_notes",     header: "internal_notes" },
  { key: "next_follow_up_at",  header: "next_follow_up_at" },
  { key: "lost_reason",        header: "lost_reason" },
  { key: "estimated_value",    header: "estimated_value" },
  { key: "quoted_value",       header: "quoted_value" },
];

function exportRequestsCsv(requests: ProductRequest[]) {
  const headerRow = CSV_COLUMNS.map((c) => c.header).join(",");
  const rows = requests.map((r) => CSV_COLUMNS.map((c) => csvEscape(r[c.key])).join(","));
  const csv = [headerRow, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `carzix-requests-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const STATUS_FILTERS = ["all", "new", "contacted", "quoted", "won", "lost"] as const;
type StatusFilter = typeof STATUS_FILTERS[number];

const FOLLOW_UP_FILTERS: { key: FollowUpFilter; labelKey: "followUpAll" | "followUpDueToday" | "followUpOverdue" | "followUpNone" }[] = [
  { key: "all",        labelKey: "followUpAll" },
  { key: "dueToday",   labelKey: "followUpDueToday" },
  { key: "overdue",    labelKey: "followUpOverdue" },
  { key: "noFollowUp", labelKey: "followUpNone" },
];

const STATUS_CHIP_CONFIG: Array<{
  key: StatusFilter;
  labelKey: "statusAll" | "newBadge" | "contacted" | "quoted" | "won" | "lost";
  accent: string;
}> = [
  { key: "all",       labelKey: "statusAll",   accent: C.action },
  { key: "new",       labelKey: "newBadge",    accent: C.warning },
  { key: "contacted", labelKey: "contacted",   accent: C.info },
  { key: "quoted",    labelKey: "quoted",      accent: C.goldHi },
  { key: "won",       labelKey: "won",         accent: C.success },
  { key: "lost",      labelKey: "lost",        accent: C.danger },
];

function matchesSearch(r: ProductRequest, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  return [r.customer_name, r.company_name, r.email, r.phone, r.product_name, r.city].some((field) =>
    (field ?? "").toLowerCase().includes(needle)
  );
}

function statusLabel(status: string | null | undefined, lang: Lang): string {
  const keyMap = { new: "newBadge", contacted: "contacted", quoted: "quoted", won: "won", lost: "lost" } as const;
  return t(keyMap[normalizedRequestStatus(status)], lang);
}

function formatMoney(value: number | null): string {
  return `QAR ${value!.toLocaleString()}`;
}

function FollowUpIndicator({ r, lang }: { r: ProductRequest; lang: Lang }) {
  if (!r.next_follow_up_at) {
    if (hasNoFollowUp(r.next_follow_up_at, r.status)) {
      return (
        <span className="inline-flex items-center gap-1 text-xs" style={{ color: C.muted }}>
          <Calendar size={11} /> {t("followUpNone", lang)}
        </span>
      );
    }
    return null;
  }
  const overdue = isOverdue(r.next_follow_up_at, r.status);
  const dueToday = isDueToday(r.next_follow_up_at);
  const color = overdue ? C.danger : dueToday ? C.warning : C.muted;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color }}>
      {overdue ? <AlertCircle size={11} /> : <Calendar size={11} />}
      {new Date(r.next_follow_up_at).toLocaleDateString()}
    </span>
  );
}

export function RequestsTab({ lang, onCreateQuotation }: { lang: Lang; onCreateQuotation?: (request: ProductRequest) => void }) {
  const isAr = lang === "ar";
  const [requests, setRequests] = useState<ProductRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [businessTypeFilter, setBusinessTypeFilter] = useState<string>("all");
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilter>("all");
  const [salesDetailsRequest, setSalesDetailsRequest] = useState<ProductRequest | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [requestQuotationIds, setRequestQuotationIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("product_requests")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[RequestsTab] product_requests SELECT error:", error);
      setLoadError(true);
    } else {
      setLoadError(false);
    }
    setRequests(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (requests.length === 0) { setRequestQuotationIds(new Set()); return; }
    supabase
      .from("quotations")
      .select("request_id")
      .in("request_id", requests.map((r) => r.id))
      .then(({ data }) => {
        setRequestQuotationIds(
          new Set((data ?? []).filter((q) => q.request_id).map((q) => q.request_id as string))
        );
      });
  }, [requests]);

  function showFeedback(type: "success" | "error", message: string) {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ type, message });
    feedbackTimer.current = setTimeout(() => setFeedback(null), 3500);
  }

  async function handleCopy(value: string) {
    const ok = await copyToClipboard(value);
    showFeedback(ok ? "success" : "error", t(ok ? "copied" : "copyError", lang));
  }

  async function updateStatus(id: string, status: string) {
    const { error } = await supabase.from("product_requests").update({ status }).eq("id", id);
    if (error) {
      console.error("[RequestsTab] status update failed:", error);
      showFeedback("error", t("updateError", lang));
      return;
    }
    setRequests((prev) => prev.map((r) => r.id === id ? { ...r, status } : r));
    showFeedback("success", t("updateSuccess", lang));
  }

  function handleSalesDetailsSaved(updated: ProductRequest) {
    setRequests((prev) => prev.map((r) => r.id === updated.id ? updated : r));
    setSalesDetailsRequest(null);
    showFeedback("success", t("saveDetailsSuccess", lang));
  }

  const businessTypeOptions = Array.from(
    new Set(requests.map((r) => r.business_type).filter((v): v is string => !!v))
  ).sort();

  const filtered = requests.filter((r) =>
    matchesSearch(r, search) &&
    (statusFilter === "all" || normalizedRequestStatus(r.status) === statusFilter) &&
    (businessTypeFilter === "all" || r.business_type === businessTypeFilter) &&
    matchesFollowUpFilter(r, followUpFilter)
  );

  const statusCounts = { new: 0, contacted: 0, quoted: 0, won: 0, lost: 0 };
  for (const r of requests) statusCounts[normalizedRequestStatus(r.status)]++;

  const followUpCounts: Record<FollowUpFilter, number> = {
    all: requests.length,
    dueToday: requests.filter((r) => isDueToday(r.next_follow_up_at)).length,
    overdue: requests.filter((r) => isOverdue(r.next_follow_up_at, r.status)).length,
    noFollowUp: requests.filter((r) => hasNoFollowUp(r.next_follow_up_at, r.status)).length,
  };

  const filtersActive = search !== "" || statusFilter !== "all" || businessTypeFilter !== "all" || followUpFilter !== "all";

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setBusinessTypeFilter("all");
    setFollowUpFilter("all");
  }

  const inp = inputStyle();

  // Gentelella table header style
  const thSt: CSSProperties = {
    padding: "8px 14px",
    textAlign: isAr ? "right" : "left",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: ".05em",
    textTransform: "uppercase",
    color: C.mutedDim,
    whiteSpace: "nowrap",
    borderBottom: `1px solid ${C.border}`,
    background: C.surface2,
  };

  const tdSt: CSSProperties = {
    padding: "9px 14px",
    fontSize: 13,
    verticalAlign: "middle",
    borderBottom: `1px solid ${C.borderLight}`,
  };

  // Expanded detail row content (shared between desktop table and mobile cards)
  function DetailPanel({ r }: { r: ProductRequest }) {
    const current = normalizedRequestStatus(r.status);
    return (
      <div>
        <div className="grid sm:grid-cols-2 gap-3 mb-3">
          <CopyableField label={t("fullName", lang)} value={r.customer_name} copyLabel={t("copyName", lang)} onCopy={() => handleCopy(r.customer_name)} />
          <CopyableField label={t("email", lang)} value={r.email ?? ""} copyLabel={t("copyEmail", lang)} valueColor={C.action} onCopy={() => handleCopy(r.email ?? "")}
            extraActions={
              <a href={`mailto:${r.email}`} onClick={(e) => e.stopPropagation()} title={t("sendEmail", lang)} aria-label={t("sendEmail", lang)}
                className="inline-flex items-center justify-center w-6 h-6 rounded shrink-0"
                style={{ color: C.muted, background: C.surface, border: `1px solid ${C.border}` }}>
                <Mail size={12} />
              </a>
            }
          />
          {r.phone && (
            <CopyableField label={t("phone", lang)} value={r.phone} copyLabel={t("copyPhone", lang)} onCopy={() => handleCopy(r.phone!)}
              extraActions={
                <a href={toWhatsAppLink(r.phone)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title={t("openWhatsapp", lang)} aria-label={t("openWhatsapp", lang)}
                  className="inline-flex items-center justify-center w-6 h-6 rounded shrink-0"
                  style={{ color: C.success, background: C.surface, border: `1px solid ${C.border}` }}>
                  <MessageCircle size={12} />
                </a>
              }
            />
          )}
          {r.company_name && <CopyableField label={t("companyName", lang)} value={r.company_name} copyLabel={t("copyCompany", lang)} onCopy={() => handleCopy(r.company_name!)} />}
          {r.city && <CopyableField label={t("city", lang)} value={r.city} copyLabel={t("copyCity", lang)} onCopy={() => handleCopy(r.city!)} />}
          {r.business_type && (
            <div>
              <p className="text-xs mb-1" style={{ color: C.muted }}>{t("businessType", lang)}</p>
              <p className="text-sm" style={{ color: C.text, userSelect: "text" }}>{r.business_type}</p>
            </div>
          )}
          {r.notes && (
            <div className="sm:col-span-2">
              <p className="text-xs mb-1" style={{ color: C.muted }}>{t("notes", lang)}</p>
              <p className="text-sm leading-relaxed" style={{ color: C.text, userSelect: "text" }}>{r.notes}</p>
            </div>
          )}
          {normalizedRequestStatus(r.status) === "lost" && r.lost_reason && (
            <div className="sm:col-span-2">
              <p className="text-xs mb-1" style={{ color: C.danger }}>{t("lostReason", lang)}</p>
              <p className="text-sm leading-relaxed" style={{ color: C.text, userSelect: "text" }}>{r.lost_reason}</p>
            </div>
          )}
          {r.internal_notes && (
            <div className="sm:col-span-2">
              <p className="text-xs mb-1" style={{ color: C.muted }}>{t("internalNotes", lang)}</p>
              <p className="text-sm leading-relaxed" style={{ color: C.text, userSelect: "text" }}>{r.internal_notes}</p>
            </div>
          )}
          {(r.estimated_value != null || r.quoted_value != null) && (
            <div className="sm:col-span-2 flex gap-4">
              {r.estimated_value != null && (
                <div>
                  <p className="text-xs mb-1" style={{ color: C.muted }}>{t("estimatedValue", lang)}</p>
                  <p className="text-sm font-semibold" style={{ color: C.text }}>{formatMoney(r.estimated_value)}</p>
                </div>
              )}
              {r.quoted_value != null && (
                <div>
                  <p className="text-xs mb-1" style={{ color: C.muted }}>{t("quotedValue", lang)}</p>
                  <p className="text-sm font-semibold" style={{ color: C.warning }}>{formatMoney(r.quoted_value)}</p>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => updateStatus(r.id, "contacted")} disabled={current === "contacted"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium disabled:opacity-40"
            style={{ background: "#1565A015", color: C.info, border: "1px solid #1565A030" }}>
            <Check size={12} /> {t("markContacted", lang)}
          </button>
          <button onClick={() => updateStatus(r.id, "quoted")} disabled={current === "quoted"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium disabled:opacity-40"
            style={{ background: "#D4AF3715", color: C.warning, border: "1px solid rgba(212,175,55,0.20)" }}>
            <Check size={12} /> {t("markQuoted", lang)}
          </button>
          <button onClick={() => updateStatus(r.id, "won")} disabled={current === "won"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium disabled:opacity-40"
            style={{ background: "rgba(47,179,68,0.08)", color: C.success, border: "1px solid rgba(47,179,68,0.20)" }}>
            <Check size={12} /> {t("markWon", lang)}
          </button>
          <button onClick={() => updateStatus(r.id, "lost")} disabled={current === "lost"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium disabled:opacity-40"
            style={{ background: "rgba(214,57,57,0.08)", color: C.danger, border: "1px solid rgba(214,57,57,0.20)" }}>
            <X size={12} /> {t("markLost", lang)}
          </button>
          <button onClick={() => updateStatus(r.id, "new")} disabled={current === "new"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium disabled:opacity-40"
            style={{ background: C.surface, color: C.muted, border: `1px solid ${C.border}` }}>
            {t("reopenReq", lang)}
          </button>
          <button onClick={() => setSalesDetailsRequest(r)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
            style={{ background: C.actionDim, color: C.actionHi, border: `1px solid ${C.action}55` }}>
            <ClipboardList size={12} /> {t("salesDetails", lang)}
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            {requestQuotationIds.has(r.id) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold"
                style={{ background: C.success + "18", color: C.success, border: `1px solid ${C.success}33` }}>
                <Check size={10} /> {t("quotationCreatedBadge", lang)}
              </span>
            )}
            <button
              onClick={() => onCreateQuotation ? onCreateQuotation(r) : showFeedback("success", t("quotationComingSoon", lang))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold"
              style={{ background: C.goldDim, color: C.goldHi, border: `1px solid ${C.goldBorder}` }}>
              <FileText size={12} /> {t("createQuotation", lang)}
            </button>
          </div>
          <button
            onClick={() => showFeedback("success", t("convertComingSoon", lang))}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
            style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}>
            <Users2 size={12} /> {t("convertToCustomer", lang)}
          </button>
          <button
            onClick={async () => {
              if (requestQuotationIds.has(r.id)) {
                showFeedback("error", t("deleteRequestLinked", lang));
                return;
              }
              if (!window.confirm(t("confirmDeleteRequest", lang))) return;
              const { error } = await supabase.from("product_requests").delete().eq("id", r.id);
              if (error) {
                showFeedback("error", t("updateError", lang));
              } else {
                setRequests((prev) => prev.filter((x) => x.id !== r.id));
                setExpanded(null);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
            style={{ background: C.danger + "14", color: C.danger, border: `1px solid ${C.danger}33` }}>
            <Trash2 size={12} /> {t("deleteRequest", lang)}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        pretitle={isAr ? "المبيعات" : "Sales"}
        title={t("quoteReqs", lang)}
        actions={
          <button onClick={() => exportRequestsCsv(filtered)} disabled={filtered.length === 0}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40"
            style={{ background: C.action, color: "#FFFFFF" }}>
            <Download size={14} /> {t("exportCsv", lang)}
          </button>
        }
      />

      {/* Compact stat strip */}
      {!loading && requests.length > 0 && (
        <div
          className="grid rounded-lg overflow-hidden mb-4"
          style={{
            gridTemplateColumns: "repeat(6, minmax(0,1fr))",
            background: C.surface,
            border: `1px solid ${C.border}`,
            boxShadow: C.shadow,
          }}
        >
          {[
            { label: t("statusAll", lang),  value: requests.length,        color: C.text },
            { label: t("newBadge", lang),   value: statusCounts.new,       color: C.warning },
            { label: t("contacted", lang),  value: statusCounts.contacted, color: C.info },
            { label: t("quoted", lang),     value: statusCounts.quoted,    color: C.brand },
            { label: t("won", lang),        value: statusCounts.won,       color: C.success },
            { label: t("lost", lang),       value: statusCounts.lost,      color: C.danger },
          ].map((s, i) => (
            <div
              key={s.label}
              className="px-3 py-3 text-center"
              style={{ borderInlineEnd: i < 5 ? `1px solid ${C.borderLight}` : "none" }}
            >
              <p className="text-[20px] font-bold tabular-nums leading-none mb-0.5" style={{ color: s.color }}>{s.value}</p>
              <p className="text-[10px] uppercase tracking-[0.4px] font-medium" style={{ color: C.mutedDim }}>{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {loadError && <div className="mb-4"><ErrorState message={t("loadError", lang)} /></div>}

      {feedback && (
        <div className="mb-4 px-3 py-2 rounded-lg text-sm" style={
          feedback.type === "success"
            ? { background: "rgba(47,179,68,0.08)", color: C.success, border: "1px solid rgba(47,179,68,0.20)" }
            : { background: "rgba(214,57,57,0.08)", color: C.danger, border: "1px solid rgba(214,57,57,0.20)" }
        }>
          {feedback.message}
        </div>
      )}

      {/* Status chips */}
      <Toolbar className="!mb-3 flex-wrap">
        {STATUS_CHIP_CONFIG.map((s) => {
          const count = s.key === "all" ? requests.length : statusCounts[s.key as keyof typeof statusCounts];
          return (
            <ToolbarChip key={s.key} active={statusFilter === s.key} accent={s.accent} onClick={() => setStatusFilter(s.key)}>
              {t(s.labelKey, lang)} · {count}
            </ToolbarChip>
          );
        })}
      </Toolbar>

      {/* Search + secondary filters */}
      <Toolbar>
        <div className="grid sm:grid-cols-12 gap-3 flex-1 w-full">
          <div className="sm:col-span-5">
            <input style={inp} placeholder={t("searchPlaceholder", lang)} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="sm:col-span-4">
            <select style={inp} value={followUpFilter} onChange={(e) => setFollowUpFilter(e.target.value as FollowUpFilter)}>
              {FOLLOW_UP_FILTERS.map((f) => (
                <option key={f.key} value={f.key}>{t(f.labelKey, lang)}{f.key !== "all" ? ` · ${followUpCounts[f.key]}` : ""}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select style={inp} value={businessTypeFilter} onChange={(e) => setBusinessTypeFilter(e.target.value)}>
              <option value="all">{t("allBusinessTypes", lang)}</option>
              {businessTypeOptions.map((bt) => <option key={bt} value={bt}>{bt}</option>)}
            </select>
          </div>
        </div>
        {filtersActive && (
          <button onClick={clearFilters} className="px-3 py-1.5 rounded-lg text-xs font-medium shrink-0"
            style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}>
            {t("clearFilters", lang)}
          </button>
        )}
      </Toolbar>

      {loading ? (
        <LoadingState />
      ) : requests.length === 0 ? (
        <EmptyState message={t("noRequests", lang)} />
      ) : filtered.length === 0 ? (
        <EmptyState message={t("noResultsFound", lang)} />
      ) : (
        <>
          {/* ── Desktop: Gentelella compact table ── */}
          <div className="hidden sm:block rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}`, boxShadow: C.shadow }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, background: C.surface }}>
                <thead>
                  <tr>
                    <th style={thSt}>{isAr ? "العميل" : "Customer"}</th>
                    <th style={thSt}>{t("companyName", lang)}</th>
                    <th style={thSt}>{isAr ? "المنتج" : "Product"}</th>
                    <th style={thSt}>{t("status", lang)}</th>
                    <th style={thSt}>{t("nextFollowUp", lang)}</th>
                    <th style={thSt}>{isAr ? "التاريخ" : "Date"}</th>
                    <th style={{ ...thSt, textAlign: "center", width: 128 }}>{t("actions", lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.flatMap((r) => {
                    const isExp = expanded === r.id;
                    const isNew = normalizedRequestStatus(r.status) === "new";
                    const rowBg = isNew ? `${C.action}04` : "transparent";
                    return [
                      <tr
                        key={r.id}
                        onClick={() => setExpanded(isExp ? null : r.id)}
                        style={{ borderBottom: `1px solid ${C.borderLight}`, cursor: "pointer", background: isExp ? C.surface2 : rowBg }}
                        onMouseEnter={(e) => { if (!isExp) e.currentTarget.style.background = C.surface2; }}
                        onMouseLeave={(e) => { if (!isExp) e.currentTarget.style.background = rowBg; }}
                      >
                        <td style={tdSt}>
                          <div className="font-semibold" style={{ color: C.text, fontSize: 13 }}>{r.customer_name}</div>
                          <div style={{ color: C.mutedDim, fontSize: 11 }}>{r.email}</div>
                        </td>
                        <td style={{ ...tdSt, color: C.muted }}>{r.company_name ?? "—"}</td>
                        <td style={tdSt}>
                          <div style={{ color: C.muted }}>{r.product_name ?? t("noProduct", lang)}</div>
                          {r.quantity != null && <div style={{ color: C.mutedDim, fontSize: 11 }}>×{r.quantity}</div>}
                        </td>
                        <td style={tdSt}>
                          <StatusBadge color={statusBadgeColor(r.status)}>{statusLabel(r.status, lang)}</StatusBadge>
                        </td>
                        <td style={tdSt}>
                          <FollowUpIndicator r={r} lang={lang} />
                        </td>
                        <td style={{ ...tdSt, color: C.mutedDim, fontSize: 12, whiteSpace: "nowrap" }}>
                          {new Date(r.created_at).toLocaleDateString()}
                        </td>
                        <td style={{ ...tdSt, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1">
                            {r.phone && (
                              <a href={toWhatsAppLink(r.phone)} target="_blank" rel="noopener noreferrer"
                                title={t("openWhatsapp", lang)}
                                className="inline-flex items-center justify-center w-7 h-7 rounded"
                                style={{ color: "#25D366", border: "1px solid rgba(37,211,102,0.25)", background: "rgba(37,211,102,0.06)" }}>
                                <MessageCircle size={13} />
                              </a>
                            )}
                            <button
                              onClick={() => onCreateQuotation ? onCreateQuotation(r) : showFeedback("success", t("quotationComingSoon", lang))}
                              title={t("createQuotation", lang)}
                              className="inline-flex items-center justify-center w-7 h-7 rounded"
                              style={{ color: C.goldHi, border: `1px solid ${C.goldBorder}`, background: C.goldDim }}>
                              <FileText size={13} />
                            </button>
                            <button
                              onClick={() => setSalesDetailsRequest(r)}
                              title={t("salesDetails", lang)}
                              className="inline-flex items-center justify-center w-7 h-7 rounded"
                              style={{ color: C.action, border: `1px solid ${C.action}33`, background: C.actionDim }}>
                              <ClipboardList size={13} />
                            </button>
                            <ChevronDown size={14} style={{ color: C.mutedDim, flexShrink: 0, transform: isExp ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                          </div>
                        </td>
                      </tr>,
                      ...(isExp ? [
                        <tr key={`${r.id}-det`}>
                          <td colSpan={7} style={{ padding: "16px 20px", background: C.surface2, borderBottom: `1px solid ${C.border}` }}>
                            <DetailPanel r={r} />
                          </td>
                        </tr>
                      ] : [])
                    ];
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2.5 text-xs" style={{ color: C.mutedDim, borderTop: `1px solid ${C.borderLight}`, background: C.surface }}>
              {filtered.length} {isAr ? "نتيجة" : "results"}{filtered.length < requests.length && ` / ${requests.length} ${isAr ? "إجمالي" : "total"}`}
            </div>
          </div>

          {/* ── Mobile: accordion cards ── */}
          <div className="sm:hidden space-y-3">
            {filtered.map((r) => (
              <div key={r.id} className="rounded-lg"
                style={{ background: C.surface, border: `1px solid ${normalizedRequestStatus(r.status) === "new" ? C.action + "44" : C.border}` }}>
                <button className="w-full flex items-center justify-between gap-4 p-4 text-left" onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
                  <div className="flex items-center gap-3 min-w-0 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold" style={{ color: C.text }}>{r.customer_name}</p>
                      <p className="text-xs" style={{ color: C.muted }}>
                        {r.product_name ?? t("noProduct", lang)} · {t("qty", lang)}: {r.quantity ?? 1}
                      </p>
                    </div>
                    <StatusBadge color={statusBadgeColor(r.status)}>{statusLabel(r.status, lang)}</StatusBadge>
                    <FollowUpIndicator r={r} lang={lang} />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs" style={{ color: C.muted }}>{new Date(r.created_at).toLocaleDateString()}</span>
                    <ChevronDown size={16} style={{ color: C.muted, transform: expanded === r.id ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
                  </div>
                </button>
                {expanded === r.id && (
                  <div className="px-4 pb-4 pt-3 space-y-3" style={{ borderTop: `1px solid ${C.border}` }}>
                    <DetailPanel r={r} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {salesDetailsRequest && (
        <SalesDetailsModal
          lang={lang}
          request={salesDetailsRequest}
          onClose={() => setSalesDetailsRequest(null)}
          onSaved={handleSalesDetailsSaved}
        />
      )}
    </div>
  );
}
