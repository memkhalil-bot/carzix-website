import type { ReactNode } from "react";
import { C } from "./theme";

// InApp-style toolbar: search-left + filter/export buttons right, surface2 bg
export function Toolbar({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-2.5 mb-3 ${className}`}
      style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: C.shadow }}
    >
      {children}
    </div>
  );
}

export function ToolbarChip({
  active,
  accent,
  onClick,
  children,
}: {
  active: boolean;
  accent: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors"
      style={
        active
          ? { background: `${accent}12`, color: accent, border: `1px solid ${accent}40` }
          : { background: C.surface2, color: C.mutedDim, border: `1px solid ${C.border}` }
      }
    >
      {children}
    </button>
  );
}
