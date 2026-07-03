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
