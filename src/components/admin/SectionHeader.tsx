import type { ReactNode } from "react";
import { C } from "./theme";

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  count?: number;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

// Gentelella page-header pattern: title + optional count badge + actions on right
export function SectionHeader({ title, subtitle, count, icon, actions, className = "" }: SectionHeaderProps) {
  return (
    <div className={`flex items-center justify-between mb-4 flex-wrap gap-3 ${className}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon && (
            <div
              className="flex items-center justify-center w-7 h-7 rounded shrink-0"
              style={{ background: C.actionDim, color: C.action }}
            >
              {icon}
            </div>
          )}
          <h2 className="text-base font-semibold" style={{ color: C.text }}>{title}</h2>
          {count != null && (
            <span
              className="px-1.5 py-0.5 rounded text-[11px] font-semibold"
              style={{ background: C.surface2, color: C.mutedDim, border: `1px solid ${C.border}` }}
            >
              {count}
            </span>
          )}
        </div>
        {subtitle && <p className="text-xs mt-0.5" style={{ color: C.mutedDim }}>{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

// Gentelella top-of-page header: pretitle + title + right actions, with bottom border
export function PageHeader({ pretitle, title, actions }: { pretitle?: string; title: string; actions?: ReactNode }) {
  return (
    <div
      className="flex items-end justify-between flex-wrap gap-3 mb-5 pb-4"
      style={{ borderBottom: `1px solid ${C.border}` }}
    >
      <div>
        {pretitle && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] mb-0.5" style={{ color: C.mutedDim }}>
            {pretitle}
          </p>
        )}
        <h1 className="text-[17px] font-bold leading-tight" style={{ color: C.text }}>{title}</h1>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

// Compact horizontal stat strip (4–8 numbers in one card row)
export function StatStrip({ stats }: { stats: { label: string; value: string | number; accent?: string }[] }) {
  return (
    <div
      className="grid rounded-lg mb-5 overflow-hidden"
      style={{
        gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))`,
        background: C.surface,
        border: `1px solid ${C.border}`,
        boxShadow: C.shadow,
      }}
    >
      {stats.map((s, i) => (
        <div
          key={s.label}
          className="px-4 py-3 text-center"
          style={{ borderInlineEnd: i < stats.length - 1 ? `1px solid ${C.borderLight}` : "none" }}
        >
          <p className="text-xl font-bold tabular-nums leading-none mb-1" style={{ color: s.accent ?? C.text }}>
            {s.value}
          </p>
          <p className="text-[10px] uppercase tracking-[0.4px] font-semibold" style={{ color: C.mutedDim }}>
            {s.label}
          </p>
        </div>
      ))}
    </div>
  );
}
