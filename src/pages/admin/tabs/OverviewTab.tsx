import { useEffect, useState } from "react";
import { Loader2, AlertCircle, CalendarClock, CalendarOff, ClipboardList, FileText, Trophy, PhoneCall, Inbox } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Quotation, ProductRequest } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { StatusBadge, StatusDot } from "@/components/admin/StatusBadge";
import type { BadgeColor } from "@/components/admin/StatusBadge";
import { ErrorState } from "@/components/admin/AdminTable";
import { PageHeader } from "@/components/admin/SectionHeader";
import { normalizedRequestStatus, statusBadgeColor } from "../requestStatus";
import { isDueToday, isOverdue, hasNoFollowUp } from "../followUp";
import type { TabId } from "@/components/admin/AdminSidebar";

function sum(vals: (number | null)[]): number {
  return vals.reduce((a: number, v) => a + (v ?? 0), 0);
}

function fmtMoney(v: number): string {
  return `QAR ${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function relDate(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-GB", { day: "numeric", month: "short" });
}

function statusLabel(status: string | null | undefined, lang: Lang): string {
  const keyMap = { new: "newBadge", contacted: "contacted", quoted: "quoted", won: "won", lost: "lost" } as const;
  return t(keyMap[normalizedRequestStatus(status)], lang);
}

const QUOT_STATUS_COLOR: Record<string, BadgeColor> = {
  accepted: "green", sent: "blue", generated: "blue", rejected: "red", expired: "yellow", draft: "gray",
};

function PanelCard({ title, action, onAction, children }: {
  title: string; action?: string; onAction?: () => void; children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg flex flex-col" style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}>
      <div className="flex items-center justify-between px-4 py-2.5 shrink-0" style={{ borderBottom: `1px solid ${C.borderLight}` }}>
        <p className="text-[11px] font-semibold uppercase tracking-[0.5px]" style={{ color: C.mutedDim }}>{title}</p>
        {action && onAction && (
          <button onClick={onAction} className="text-[11px] font-medium hover:underline" style={{ color: C.action }}>{action}</button>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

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
  const [quotations, setQuotations] = useState<Quotation[]>([]);

  useEffect(() => {
    supabase
      .from("quotations")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(8)
      .then(({ data }) => setQuotations(data ?? []));
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 size={24} style={{ color: C.action }} className="animate-spin" />
      </div>
    );
  }

  const total = requests.length;
  const byStatus = { new: 0, contacted: 0, quoted: 0, won: 0, lost: 0 };
  for (const r of requests) byStatus[normalizedRequestStatus(r.status)]++;

  const overdueCount  = requests.filter((r) => isOverdue(r.next_follow_up_at, r.status)).length;
  const dueTodayCount = requests.filter((r) => isDueToday(r.next_follow_up_at)).length;
  const noFollowUp    = requests.filter((r) => hasNoFollowUp(r.next_follow_up_at, r.status)).length;

  const wonValue = sum(requests.filter((r) => normalizedRequestStatus(r.status) === "won").map((r) => r.quoted_value));
  const convRate = total > 0 ? Math.round((byStatus.won / total) * 100) : 0;

  const recentRequests = requests.slice(0, 8);
  const recentQuots = quotations.slice(0, 6);
  const isAr = lang === "ar";

  return (
    <div className="space-y-4" dir={isAr ? "rtl" : "ltr"}>
      {error && <ErrorState message={t("loadError", lang)} />}

      <PageHeader
        pretitle={isAr ? "لوحة التحكم" : "Dashboard"}
        title={t("overview", lang)}
      />

      {/* compact stat strip */}
      <div
        className="grid rounded-lg overflow-hidden"
        style={{
          gridTemplateColumns: "repeat(6, minmax(0,1fr))",
          background: C.surface,
          border: `1px solid ${C.border}`,
          boxShadow: C.shadow,
        }}
      >
        {[
          { label: isAr ? "الكل" : "All",     value: total,             color: C.text },
          { label: t("newBadge", lang),        value: byStatus.new,       color: C.warning },
          { label: t("contacted", lang),       value: byStatus.contacted, color: C.info },
          { label: t("quoted", lang),          value: byStatus.quoted,    color: C.brand },
          { label: t("won", lang),             value: byStatus.won,       color: C.success },
          { label: t("lost", lang),            value: byStatus.lost,      color: C.danger },
        ].map((s, i) => (
          <div
            key={s.label}
            className="px-3 py-3 text-center"
            style={{ borderInlineEnd: i < 5 ? `1px solid ${C.borderLight}` : "none" }}
          >
            <p className="text-[22px] font-bold tabular-nums leading-none mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-[10px] uppercase tracking-[0.4px] font-medium" style={{ color: C.mutedDim }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* alerts */}
      {(overdueCount > 0 || dueTodayCount > 0 || noFollowUp > 0) && (
        <div className="flex gap-2 flex-wrap">
          {overdueCount > 0 && (
            <button
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-semibold"
              style={{ background: C.danger + "0d", border: `1px solid ${C.danger}22`, color: C.danger }}
              onClick={() => onNavigate?.("requests")}
            >
              <AlertCircle size={13} /> {overdueCount} {t("overdueFollowUps", lang)}
            </button>
          )}
          {dueTodayCount > 0 && (
            <button
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-semibold"
              style={{ background: C.warning + "0d", border: `1px solid ${C.warning}22`, color: "#7a4a00" }}
              onClick={() => onNavigate?.("requests")}
            >
              <CalendarClock size={13} style={{ color: C.warning }} /> {dueTodayCount} {t("followUpsDueToday", lang)}
            </button>
          )}
          {noFollowUp > 0 && (
            <button
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-medium"
              style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.mutedDim }}
              onClick={() => onNavigate?.("requests")}
            >
              <CalendarOff size={13} /> {noFollowUp} {t("noFollowUpRequests", lang)}
            </button>
          )}
        </div>
      )}

      {/* two-column operational panels */}
      <div className="grid lg:grid-cols-2 gap-4">

        {/* Recent Quote Requests table */}
        <PanelCard
          title={isAr ? "آخر طلبات الأسعار" : "Recent Quote Requests"}
          action={isAr ? "عرض الكل" : "View All"}
          onAction={() => onNavigate?.("requests")}
        >
          {recentRequests.length === 0 ? (
            <p className="text-xs text-center py-8" style={{ color: C.mutedDim }}>{t("noDataYet", lang)}</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.surface2 }}>
                  <th className="px-4 py-2 font-semibold uppercase tracking-wider text-[10px]" style={{ color: C.mutedDim, textAlign: isAr ? "right" : "left" }}>{isAr ? "العميل" : "Customer"}</th>
                  <th className="px-3 py-2 font-semibold uppercase tracking-wider text-[10px]" style={{ color: C.mutedDim, textAlign: isAr ? "right" : "left" }}>{isAr ? "المنتج" : "Product"}</th>
                  <th className="px-3 py-2 text-center font-semibold uppercase tracking-wider text-[10px]" style={{ color: C.mutedDim }}>{isAr ? "الحالة" : "Status"}</th>
                  <th className="px-3 py-2 font-semibold uppercase tracking-wider text-[10px]" style={{ color: C.mutedDim, textAlign: isAr ? "left" : "right" }}>{isAr ? "التاريخ" : "Date"}</th>
                </tr>
              </thead>
              <tbody>
                {recentRequests.map((r, i) => (
                  <tr key={r.id} style={{ borderTop: `1px solid ${C.borderLight}`, background: i % 2 === 1 ? C.surface2 + "55" : "transparent" }}>
                    <td className="px-4 py-2 font-medium truncate max-w-[120px]" style={{ color: C.text, textAlign: isAr ? "right" : "left" }}>{r.customer_name}</td>
                    <td className="px-3 py-2 truncate max-w-[110px]" style={{ color: C.muted, textAlign: isAr ? "right" : "left" }}>{r.product_name ?? "—"}</td>
                    <td className="px-3 py-2 text-center">
                      <StatusBadge color={statusBadgeColor(r.status)}>{statusLabel(r.status, lang)}</StatusBadge>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap" style={{ color: C.mutedDim, textAlign: isAr ? "left" : "right" }}>{relDate(r.created_at, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </PanelCard>

        {/* Right column */}
        <div className="space-y-4">

          {/* Win rate + won value */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: isAr ? "نسبة التحويل" : "Win Rate",  value: `${convRate}%`,     color: C.success },
              { label: isAr ? "قيمة المكاسب" : "Won Value", value: fmtMoney(wonValue), color: C.brand },
            ].map((k) => (
              <div key={k.label} className="rounded-lg px-4 py-3" style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}>
                <p className="text-[18px] font-bold tabular-nums leading-none mb-1" style={{ color: k.color }}>{k.value}</p>
                <p className="text-[10px] uppercase tracking-[0.4px]" style={{ color: C.mutedDim }}>{k.label}</p>
              </div>
            ))}
          </div>

          {/* Pipeline stages */}
          <PanelCard title={isAr ? "مسار المبيعات" : "Pipeline"}>
            <div className="divide-y" style={{ borderColor: C.borderLight }}>
              {[
                { icon: <Inbox size={12} />,         label: t("newBadge", lang),  count: byStatus.new,       color: C.warning },
                { icon: <PhoneCall size={12} />,     label: t("contacted", lang), count: byStatus.contacted, color: C.info },
                { icon: <FileText size={12} />,      label: t("quoted", lang),    count: byStatus.quoted,    color: C.brand },
                { icon: <Trophy size={12} />,        label: t("won", lang),       count: byStatus.won,       color: C.success },
                { icon: <ClipboardList size={12} />, label: t("lost", lang),      count: byStatus.lost,      color: C.danger },
              ].map((s) => (
                <div key={s.label} className="flex items-center justify-between px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span style={{ color: s.color }}>{s.icon}</span>
                    <span className="text-[12px]" style={{ color: C.text }}>{s.label}</span>
                  </div>
                  <span className="text-[13px] font-bold tabular-nums" style={{ color: s.color }}>{s.count}</span>
                </div>
              ))}
            </div>
          </PanelCard>

          {/* Recent Quotations */}
          <PanelCard
            title={isAr ? "آخر عروض الأسعار" : "Recent Quotations"}
            action={isAr ? "عرض الكل" : "View All"}
            onAction={() => onNavigate?.("quotations")}
          >
            {recentQuots.length === 0 ? (
              <div className="py-5 text-center">
                <FileText size={18} style={{ color: C.border, margin: "0 auto 4px" }} />
                <p className="text-xs" style={{ color: C.mutedDim }}>{t("noQuotationsYet", lang)}</p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: C.borderLight }}>
                {recentQuots.map((q) => (
                  <div key={q.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold truncate" style={{ color: C.text }}>{q.customer_name}</p>
                      <p className="text-[10px]" style={{ color: C.mutedDim }}>{q.quotation_number}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-bold tabular-nums" style={{ color: C.brand }}>
                        {`QAR ${(q.total_amount ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}`}
                      </span>
                      <StatusDot color={QUOT_STATUS_COLOR[q.status] ?? "gray"}>{q.status}</StatusDot>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </PanelCard>
        </div>
      </div>
    </div>
  );
}
