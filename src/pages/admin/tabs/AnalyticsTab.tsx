import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { EmptyState, LoadingState, ErrorState } from "@/components/admin/AdminTable";

type RangeFilter = "7d" | "30d" | "all";

interface EventRow {
  event_name: string;
  product_name: string | null;
  created_at: string;
}

const RANGE_DAYS: Record<RangeFilter, number | null> = { "7d": 7, "30d": 30, all: null };

function rangeStartIso(range: RangeFilter): string | null {
  const days = RANGE_DAYS[range];
  if (days == null) return null;
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function topByProduct(rows: EventRow[], eventName: string, limit = 5): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.event_name !== eventName || !r.product_name) continue;
    counts.set(r.product_name, (counts.get(r.product_name) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function AnalyticsTab({ lang }: { lang: Lang }) {
  const [range, setRange] = useState<RangeFilter>("7d");
  const [rows, setRows] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const since = rangeStartIso(range);
      let query = supabase
        .from("analytics_events")
        .select("event_name, product_name, created_at")
        .order("created_at", { ascending: false })
        .limit(5000);
      if (since) query = query.gte("created_at", since);
      const { data, error: err } = await query;
      if (cancelled) return;
      if (err) {
        console.error("[AnalyticsTab] analytics_events SELECT failed:", err);
        setError(true);
        setRows([]);
      } else {
        setError(false);
        setRows((data ?? []) as EventRow[]);
      }
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [range]);

  const counts = useMemo(() => {
    const byEvent: Record<string, number> = {};
    for (const r of rows) byEvent[r.event_name] = (byEvent[r.event_name] ?? 0) + 1;
    return byEvent;
  }, [rows]);

  const productViews = counts["product_view"] ?? 0;
  const quoteClicks = counts["quote_click"] ?? 0;
  const quoteSubmits = counts["quote_submit"] ?? 0;
  const whatsappClicks = counts["whatsapp_click"] ?? 0;
  const conversionRate = productViews > 0 ? (quoteSubmits / productViews) * 100 : 0;

  const topViewed = useMemo(() => topByProduct(rows, "product_view"), [rows]);
  const topRequested = useMemo(() => topByProduct(rows, "quote_submit"), [rows]);

  const isAr = lang === "ar";

  const maxBarVal = Math.max(productViews, quoteClicks, quoteSubmits, whatsappClicks, 1);

  return (
    <div className="space-y-5" dir={isAr ? "rtl" : "ltr"}>

      {/* Header — InApp Reports style */}
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 500, color: C.text, margin: 0, lineHeight: 1.25 }}>
          {t("analyticsTab", lang)}
        </h1>
        <p style={{ fontSize: 13, color: C.muted, margin: "4px 0 0" }}>
          {isAr ? "تحليلات الموقع وأداء المنتجات" : "View your site analytics and product performance"}
        </p>
      </div>

      {error && <ErrorState message={t("loadError", lang)} />}

      {/* Stat cards row — InApp Reports style (individual white cards) */}
      {!loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            {
              label: isAr ? "معدل التحويل" : "Conversion Rate",
              value: `${conversionRate.toFixed(1)}%`,
              sub:   isAr ? "الطلبات ÷ المشاهدات" : "submits ÷ product views",
              color: C.success,
            },
            {
              label: t("productViewsLabel", lang),
              value: productViews,
              sub:   isAr ? "منتج مُشاهَد" : "product page opens",
              color: C.info,
            },
            {
              label: t("quoteClicksLabel", lang),
              value: quoteClicks,
              sub:   isAr ? "ضغطات على طلب سعر" : "request-quote button clicks",
              color: C.warning,
            },
            {
              label: t("quoteSubmitsLabel", lang),
              value: quoteSubmits,
              sub:   isAr ? "طلب سعر مُرسَل" : "quote requests submitted",
              color: C.action,
            },
            {
              label: t("whatsappClicksLabel", lang),
              value: whatsappClicks,
              sub:   isAr ? "فتح واتساب" : "WhatsApp opens",
              color: "#25D366",
            },
          ].map((s) => (
            <div
              key={s.label}
              style={{
                background: C.surface,
                border: `1px solid ${C.border}`,
                borderRadius: 10,
                padding: "20px",
                boxShadow: C.shadow,
              }}
            >
              <p style={{ fontSize: 13, fontWeight: 500, color: C.muted, marginBottom: 14 }}>{s.label}</p>
              <p style={{ fontSize: 28, fontWeight: 700, color: s.color, lineHeight: 1, marginBottom: 6, fontVariantNumeric: "tabular-nums" }}>
                {s.value}
              </p>
              <p style={{ fontSize: 12, color: C.mutedDim, margin: 0 }}>{s.sub}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          {/* Event Distribution card — InApp "Sales Overview" style */}
          <div
            style={{
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              padding: "24px",
              boxShadow: C.shadow,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3" style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, color: C.text, margin: 0 }}>
                {isAr ? "توزيع الأحداث" : "Event Distribution"}
              </h2>
              {/* Period filter — InApp button-group style */}
              <div style={{ display: "flex", border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden" }}>
                {(["7d", "30d", "all"] as const).map((r, i, arr) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    style={{
                      padding: "5px 14px",
                      fontSize: 12,
                      fontWeight: range === r ? 600 : 400,
                      background: range === r ? C.action : "transparent",
                      color: range === r ? "#ffffff" : C.muted,
                      border: "none",
                      borderRight: i < arr.length - 1 ? `1px solid ${C.border}` : "none",
                      cursor: "pointer",
                    }}
                  >
                    {r === "7d" ? t("last7Days", lang) : r === "30d" ? t("last30Days", lang) : t("allTime", lang)}
                  </button>
                ))}
              </div>
            </div>

            {rows.length === 0 ? (
              <EmptyState message={t("noDataYet", lang)} />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {[
                  { label: t("productViewsLabel", lang), value: productViews, color: C.info },
                  { label: t("quoteClicksLabel", lang),  value: quoteClicks,  color: C.warning },
                  { label: t("quoteSubmitsLabel", lang), value: quoteSubmits, color: C.action },
                  { label: t("whatsappClicksLabel", lang), value: whatsappClicks, color: "#25D366" },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                      <span style={{ fontSize: 13, color: C.muted }}>{bar.label}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: C.text, fontVariantNumeric: "tabular-nums" }}>
                        {bar.value.toLocaleString()}
                      </span>
                    </div>
                    <div style={{ height: 7, background: C.borderLight, borderRadius: 4 }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${(bar.value / maxBarVal) * 100}%`,
                          background: bar.color,
                          borderRadius: 4,
                          minWidth: bar.value > 0 ? 4 : 0,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Products — InApp "Top Products" list-group style */}
          <div className="grid lg:grid-cols-2 gap-4">
            {/* Top Viewed */}
            <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "24px", boxShadow: C.shadow }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, color: C.text, margin: "0 0 16px" }}>
                {t("topViewedProducts", lang)}
              </h2>
              {topViewed.length === 0 ? (
                <EmptyState message={t("noDataYet", lang)} />
              ) : (
                <div>
                  {topViewed.map((p, i) => (
                    <div
                      key={p.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "10px 0",
                        borderBottom: i < topViewed.length - 1 ? `1px solid ${C.borderLight}` : "none",
                      }}
                    >
                      <div style={{
                        width: 28, height: 28, borderRadius: 6,
                        background: C.actionDim, color: C.action,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 11, fontWeight: 700, flexShrink: 0,
                      }}>
                        {i + 1}
                      </div>
                      <div style={{ flexGrow: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 14, fontWeight: 500, color: C.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {p.name}
                        </p>
                        <p style={{ fontSize: 12, color: C.muted, margin: 0 }}>
                          {p.count} {isAr ? "مشاهدة" : "views"}
                        </p>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 700, color: C.info, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                        {p.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Requested */}
            <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "24px", boxShadow: C.shadow }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, color: C.text, margin: "0 0 16px" }}>
                {t("topRequestedProducts", lang)}
              </h2>
              {topRequested.length === 0 ? (
                <EmptyState message={t("noDataYet", lang)} />
              ) : (
                <div>
                  {topRequested.map((p, i) => (
                    <div
                      key={p.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "10px 0",
                        borderBottom: i < topRequested.length - 1 ? `1px solid ${C.borderLight}` : "none",
                      }}
                    >
                      <div style={{
                        width: 28, height: 28, borderRadius: 6,
                        background: "rgba(47,179,68,0.08)", color: C.success,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 11, fontWeight: 700, flexShrink: 0,
                      }}>
                        {i + 1}
                      </div>
                      <div style={{ flexGrow: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 14, fontWeight: 500, color: C.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {p.name}
                        </p>
                        <p style={{ fontSize: 12, color: C.muted, margin: 0 }}>
                          {p.count} {isAr ? "طلب" : "requests"}
                        </p>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 700, color: C.success, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                        {p.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
