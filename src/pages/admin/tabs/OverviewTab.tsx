import { useEffect, useState } from "react";
import { Loader2, ClipboardList, Inbox, PhoneCall, FileText, Trophy, XCircle, Package, Star, CalendarClock, AlertCircle, CalendarOff, Wallet, CircleDollarSign, Percent, Gauge, Users2, TrendingUp, Clock, Send, CheckCircle, Receipt, Building } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { ProductRequest } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { MetricCard } from "@/components/admin/MetricCard";
import { BentoGrid } from "@/components/admin/BentoGrid";
import { StatusBadge, type BadgeColor } from "@/components/admin/StatusBadge";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { ErrorState } from "@/components/admin/AdminTable";
import { normalizedRequestStatus, statusBadgeColor } from "../requestStatus";
import { isDueToday, isOverdue, hasNoFollowUp } from "../followUp";
import type { TabId } from "@/components/admin/AdminSidebar";

function PhaseBadge({ phase }: { phase: number }) {
  return (
    <span
      className="px-2.5 py-1 rounded text-xs font-bold tracking-wider uppercase"
      style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}55` }}
    >
      Phase {phase}
    </span>
  );
}

function sum(values: (number | null)[]): number {
  return values.reduce((acc: number, v) => acc + (v ?? 0), 0);
}

function formatMoney(value: number): string {
  return `QAR ${value.toLocaleString()}`;
}

function mostRequestedProduct(requests: ProductRequest[]): { name: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const r of requests) {
    if (!r.product_name) continue;
    counts.set(r.product_name, (counts.get(r.product_name) ?? 0) + 1);
  }
  let best: { name: string; count: number } | null = null;
  for (const [name, count] of counts) {
    if (!best || count > best.count) best = { name, count };
  }
  return best;
}

const PIPELINE_STAGES: { key: "new" | "contacted" | "quoted" | "won" | "lost"; labelKey: "newBadge" | "contacted" | "quoted" | "won" | "lost"; color: BadgeColor }[] = [
  { key: "new",       labelKey: "newBadge",  color: "yellow" },
  { key: "contacted", labelKey: "contacted", color: "blue" },
  { key: "quoted",    labelKey: "quoted",    color: "yellow" },
  { key: "won",       labelKey: "won",       color: "green" },
  { key: "lost",      labelKey: "lost",      color: "red" },
];


export function OverviewTab({
  lang,
  requests,
  loading,
  error,
  onNavigate,
}: {
  lang: Lang;
  requests: ProductRequest[];
  loading: boolean;
  error?: boolean;
  onNavigate?: (tab: TabId) => void;
}) {
  const [activeProducts, setActiveProducts] = useState<number | null>(null);

  useEffect(() => {
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .then(({ count }) => setActiveProducts(count ?? 0));
  }, []);

  const total = requests.length;
  const byStatus = { new: 0, contacted: 0, quoted: 0, won: 0, lost: 0 };
  for (const r of requests) byStatus[normalizedRequestStatus(r.status)]++;
  const latest5 = requests.slice(0, 5);
  const topProduct = mostRequestedProduct(requests);

  const dueTodayCount = requests.filter((r) => isDueToday(r.next_follow_up_at)).length;
  const overdueCount = requests.filter((r) => isOverdue(r.next_follow_up_at, r.status)).length;
  const noFollowUpCount = requests.filter((r) => hasNoFollowUp(r.next_follow_up_at, r.status)).length;

  const estimatedPipelineValue = sum(
    requests.filter((r) => normalizedRequestStatus(r.status) !== "lost").map((r) => r.estimated_value)
  );
  const quotedPipelineValue = sum(
    requests.filter((r) => {
      const s = normalizedRequestStatus(r.status);
      return s === "quoted" || s === "won";
    }).map((r) => r.quoted_value)
  );
  const wonValue = sum(requests.filter((r) => normalizedRequestStatus(r.status) === "won").map((r) => r.quoted_value));
  const conversionRate = total > 0 ? (byStatus.won / total) * 100 : 0;

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 size={28} style={{ color: C.action }} className="animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {error && <ErrorState message={t("loadError", lang)} />}

      {/* Alerts strip — only shown when there are actionable items */}
      {(overdueCount > 0 || dueTodayCount > 0 || noFollowUpCount > 0) && (
        <div className="flex flex-wrap gap-3">
          {overdueCount > 0 && (
            <div
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg flex-1 min-w-[160px] cursor-pointer"
              style={{ background: "rgba(214,57,57,0.06)", border: "1px solid rgba(214,57,57,0.20)" }}
              onClick={() => onNavigate?.("requests")}
              role="button"
              tabIndex={0}
            >
              <AlertCircle size={14} style={{ color: C.danger, flexShrink: 0 }} />
              <span className="text-xs font-semibold" style={{ color: "#b52424" }}>
                {overdueCount} {t("overdueFollowUps", lang)}
              </span>
            </div>
          )}
          {dueTodayCount > 0 && (
            <div
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg flex-1 min-w-[160px] cursor-pointer"
              style={{ background: "rgba(245,159,0,0.08)", border: "1px solid rgba(245,159,0,0.25)" }}
              onClick={() => onNavigate?.("requests")}
              role="button"
              tabIndex={0}
            >
              <CalendarClock size={14} style={{ color: C.warning, flexShrink: 0 }} />
              <span className="text-xs font-semibold" style={{ color: "#8a5900" }}>
                {dueTodayCount} {t("followUpsDueToday", lang)}
              </span>
            </div>
          )}
          {noFollowUpCount > 0 && (
            <div
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg flex-1 min-w-[160px] cursor-pointer"
              style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}
              onClick={() => onNavigate?.("requests")}
              role="button"
              tabIndex={0}
            >
              <CalendarOff size={14} style={{ color: C.mutedDim, flexShrink: 0 }} />
              <span className="text-xs font-semibold" style={{ color: C.mutedDim }}>
                {noFollowUpCount} {t("noFollowUpRequests", lang)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Pipeline summary */}
      <div>
        <SectionHeader title={t("pipelineSummary", lang)} icon={<Gauge size={15} />} />
        <BentoGrid>
          <MetricCard label={t("totalRequests", lang)}     value={total}              accent={C.brand}   icon={<ClipboardList size={16} />} size="hero" />
          <MetricCard label={t("newRequests", lang)}       value={byStatus.new}       accent={C.warning} icon={<Inbox size={16} />} />
          <MetricCard label={t("contactedRequests", lang)} value={byStatus.contacted} accent={C.info}    icon={<PhoneCall size={16} />} />
          <MetricCard label={t("quotedRequests", lang)}    value={byStatus.quoted}    accent={C.warning} icon={<FileText size={16} />} />
          <MetricCard label={t("wonRequests", lang)}       value={byStatus.won}       accent={C.success} icon={<Trophy size={16} />} />
          <MetricCard label={t("lostRequests", lang)}      value={byStatus.lost}      accent={C.danger}  icon={<XCircle size={16} />} />
          <MetricCard
            label={t("activeProducts", lang)}
            value={activeProducts ?? "…"}
            accent={C.action}
            icon={<Package size={16} />}
          />
          <MetricCard
            label={t("mostRequestedProduct", lang)}
            value={topProduct ? topProduct.name : "—"}
            sub={topProduct ? `${topProduct.count} ${t("productReqs", lang)}` : undefined}
            accent={C.action}
            icon={<Star size={16} />}
          />
        </BentoGrid>
      </div>

      {/* Follow-ups & Performance */}
      <div>
        <SectionHeader title={lang === "ar" ? "المتابعة والأداء" : "Follow-ups & Performance"} icon={<Users2 size={15} />} />
        <BentoGrid>
          <MetricCard label={t("conversionRate", lang)}     value={`${conversionRate.toFixed(1)}%`} accent={C.success} icon={<Percent size={16} />} size="hero" />
          <MetricCard label={t("followUpsDueToday", lang)}  value={dueTodayCount}    accent={C.warning} icon={<CalendarClock size={16} />} />
          <MetricCard label={t("overdueFollowUps", lang)}   value={overdueCount}     accent={C.danger}  icon={<AlertCircle size={16} />} />
          <MetricCard label={t("noFollowUpRequests", lang)} value={noFollowUpCount}  accent={C.muted}   icon={<CalendarOff size={16} />} />
          <MetricCard label={t("estPipelineValue", lang)}    value={formatMoney(estimatedPipelineValue)} accent={C.action}  icon={<Wallet size={16} />} />
          <MetricCard label={t("quotedPipelineValue", lang)} value={formatMoney(quotedPipelineValue)}    accent={C.warning} icon={<CircleDollarSign size={16} />} />
          <MetricCard label={t("wonValueLabel", lang)}       value={formatMoney(wonValue)}               accent={C.success} icon={<Trophy size={16} />} />
        </BentoGrid>
      </div>

      {/* Quotations summary — Phase 2 placeholder */}
      <div>
        <SectionHeader
          title={t("quotationsSummary", lang)}
          icon={<FileText size={15} />}
          actions={<PhaseBadge phase={2} />}
        />
        <BentoGrid>
          <MetricCard label={t("draftQuotations", lang)}    value={0} accent={C.warning} icon={<Clock size={16} />}           sub={t("comingPhase2", lang)} />
          <MetricCard label={t("sentQuotations", lang)}     value={0} accent={C.info}    icon={<Send size={16} />}            sub={t("comingPhase2", lang)} />
          <MetricCard label={t("acceptedQuotations", lang)} value={0} accent={C.success} icon={<CheckCircle size={16} />}    sub={t("comingPhase2", lang)} />
          <MetricCard label={t("acceptedValue", lang)}      value="QAR 0" accent={C.brand} icon={<CircleDollarSign size={16} />} size="hero" sub={t("comingPhase2", lang)} />
        </BentoGrid>
      </div>

      {/* Finance summary — Phase 4 placeholder */}
      <div>
        <SectionHeader
          title={t("financeSummaryLabel", lang)}
          icon={<Wallet size={15} />}
          actions={<PhaseBadge phase={4} />}
        />
        <BentoGrid>
          <MetricCard label={t("expensesTotal", lang)}  value="QAR 0" accent={C.warning} icon={<Receipt size={16} />}          sub={t("comingPhase4", lang)} size="hero" />
          <MetricCard label={t("totalPayables", lang)}  value="QAR 0" accent={C.danger}  icon={<Building size={16} />}         sub={t("comingPhase4", lang)} />
          <MetricCard label={t("revenueLabel", lang)}   value="QAR 0" accent={C.success} icon={<CircleDollarSign size={16} />} sub={t("comingPhase4", lang)} />
          <MetricCard label={t("profitLabel", lang)}    value="QAR 0" accent={C.brand}   icon={<TrendingUp size={16} />}       sub={t("comingPhase4", lang)} />
        </BentoGrid>
      </div>

      {/* Recent activity */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-lg p-4" style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}>
          <div className="flex items-center justify-between mb-3" style={{ borderBottom: `1px solid ${C.borderLight}`, paddingBottom: 10 }}>
            <p className="text-[13px] font-semibold" style={{ color: C.text }}>{t("latest5Requests", lang)}</p>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("requests")}
                className="text-xs font-medium hover:underline"
                style={{ color: C.action }}
              >
                {t("viewRequests", lang)}
              </button>
            )}
          </div>
          {latest5.length === 0 ? (
            <p className="text-sm py-4 text-center" style={{ color: C.mutedDim }}>{t("noDataYet", lang)}</p>
          ) : (
            <div className="divide-y" style={{ borderColor: C.borderLight }}>
              {latest5.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium truncate" style={{ color: C.text }}>{r.customer_name}</p>
                    <p className="text-xs truncate" style={{ color: C.mutedDim }}>{r.product_name ?? "—"}</p>
                  </div>
                  <StatusBadge color={statusBadgeColor(r.status)}>
                    {t(PIPELINE_STAGES.find((s) => s.key === normalizedRequestStatus(r.status))!.labelKey, lang)}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg p-4" style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}>
          <div className="flex items-center justify-between mb-3" style={{ borderBottom: `1px solid ${C.borderLight}`, paddingBottom: 10 }}>
            <p className="text-[13px] font-semibold" style={{ color: C.text }}>{t("recentQuotations", lang)}</p>
            <span
              className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded"
              style={{ background: C.actionDim, color: C.action, border: `1px solid rgba(15,76,117,0.20)` }}
            >
              {t("comingPhase2", lang)}
            </span>
          </div>
          <div className="flex flex-col items-center justify-center py-6">
            <FileText size={24} style={{ color: C.border, marginBottom: 8 }} />
            <p className="text-sm" style={{ color: C.mutedDim }}>{t("noQuotationsYet", lang)}</p>
            <p className="text-xs mt-1" style={{ color: C.mutedDim }}>
              {lang === "ar"
                ? "تظهر عروض الأسعار هنا عند إنشائها في المرحلة 2."
                : "Quotations will appear here once created in Phase 2."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
