import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { PageHeader, SectionHeader } from "@/components/admin/SectionHeader";
import { Toolbar, ToolbarChip } from "@/components/admin/Toolbar";
import { TableWrap, Th, Td, EmptyState, LoadingState, ErrorState } from "@/components/admin/AdminTable";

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

  return (
    <div className="space-y-4">
      <PageHeader
        pretitle={isAr ? "الإدارة" : "Admin"}
        title={t("analyticsTab", lang)}
      />

      <Toolbar>
        <ToolbarChip active={range === "7d"} accent={C.action} onClick={() => setRange("7d")}>
          {t("last7Days", lang)}
        </ToolbarChip>
        <ToolbarChip active={range === "30d"} accent={C.action} onClick={() => setRange("30d")}>
          {t("last30Days", lang)}
        </ToolbarChip>
        <ToolbarChip active={range === "all"} accent={C.action} onClick={() => setRange("all")}>
          {t("allTime", lang)}
        </ToolbarChip>
      </Toolbar>

      {error && <ErrorState message={t("loadError", lang)} />}

      {!loading && (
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
            { label: isAr ? "معدل التحويل" : "Conv. Rate", value: `${conversionRate.toFixed(1)}%`, color: C.success },
            { label: t("productViewsLabel", lang),           value: productViews,                   color: C.info },
            { label: t("quoteClicksLabel", lang),            value: quoteClicks,                    color: C.warning },
            { label: t("quoteSubmitsLabel", lang),           value: quoteSubmits,                   color: C.action },
            { label: t("whatsappClicksLabel", lang),         value: whatsappClicks,                 color: C.success },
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

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <div className="grid lg:grid-cols-2 gap-5">
            <div>
              <SectionHeader title={t("topViewedProducts", lang)} className="mb-3" />
              {topViewed.length === 0 ? (
                <EmptyState message={t("noDataYet", lang)} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <Th lang={lang}>{t("name", lang)}</Th>
                      <Th lang={lang}>{t("productViewsLabel", lang)}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {topViewed.map((p) => (
                      <tr key={p.name}>
                        <Td>{p.name}</Td>
                        <Td>{p.count}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </div>

            <div>
              <SectionHeader title={t("topRequestedProducts", lang)} className="mb-3" />
              {topRequested.length === 0 ? (
                <EmptyState message={t("noDataYet", lang)} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <Th lang={lang}>{t("name", lang)}</Th>
                      <Th lang={lang}>{t("quoteSubmitsLabel", lang)}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {topRequested.map((p) => (
                      <tr key={p.name}>
                        <Td>{p.name}</Td>
                        <Td>{p.count}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
