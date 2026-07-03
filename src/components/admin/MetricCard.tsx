import type { ReactNode } from "react";
import { C } from "./theme";

// Gentelella stat card pattern: white bg, label top, bold value, sub-text trend
// hero variant: wide card, icon right-aligned, used for pipeline totals
export function MetricCard({
  label,
  value,
  sub,
  accent,
  icon,
  size = "sm",
}: {
  label: string;
  value: number | string;
  sub?: string;
  accent?: string;
  icon?: ReactNode;
  size?: "sm" | "hero";
}) {
  const isHero = size === "hero";
  const iconBg = accent ? `${accent}14` : C.actionDim;

  return (
    <div
      className={`rounded-lg ${isHero ? "p-5 sm:col-span-2 flex items-center justify-between gap-4" : "p-4"}`}
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        boxShadow: C.shadow,
      }}
    >
      {isHero ? (
        <>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.4px] mb-1" style={{ color: C.mutedDim }}>
              {label}
            </p>
            <p className="font-bold truncate text-3xl sm:text-4xl leading-none" style={{ color: accent ?? C.text }}>
              {value}
            </p>
            {sub && (
              <p className="mt-1.5 truncate text-xs" style={{ color: C.mutedDim }}>
                {sub}
              </p>
            )}
          </div>
          {icon && (
            <div
              className="flex items-center justify-center rounded-lg shrink-0 w-11 h-11"
              style={{ background: iconBg, color: accent ?? C.action }}
            >
              {icon}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.4px]" style={{ color: C.mutedDim }}>
              {label}
            </p>
            {icon && (
              <div
                className="flex items-center justify-center rounded shrink-0 w-8 h-8"
                style={{ background: iconBg, color: accent ?? C.action }}
              >
                {icon}
              </div>
            )}
          </div>
          <p className="font-bold truncate text-2xl leading-none" style={{ color: accent ?? C.text }}>
            {value}
          </p>
          {sub && (
            <p className="mt-1.5 truncate text-xs" style={{ color: C.mutedDim }}>
              {sub}
            </p>
          )}
        </>
      )}
    </div>
  );
}
