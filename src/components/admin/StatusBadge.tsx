import { C } from "./theme";

export type BadgeColor = "green" | "blue" | "red" | "gray" | "yellow";

// Light-mode badge colors aligned to Gentelella semantic palette
const COLORS: Record<BadgeColor, { bg: string; color: string; border: string; dot: string }> = {
  green:  { bg: "rgba(47,179,68,0.08)",  color: "#1a7c30", border: "rgba(47,179,68,0.20)",  dot: "#2fb344" },
  blue:   { bg: "rgba(6,111,209,0.08)",  color: "#0a4f8c", border: "rgba(6,111,209,0.20)",  dot: "#066fd1" },
  red:    { bg: "rgba(214,57,57,0.08)",  color: "#b52424", border: "rgba(214,57,57,0.20)",  dot: "#d63939" },
  yellow: { bg: "rgba(245,159,0,0.10)",  color: "#8a5900", border: "rgba(245,159,0,0.25)",  dot: "#f59f00" },
  gray:   { bg: "rgba(126,136,150,0.08)",color: C.mutedDim, border: "rgba(126,136,150,0.20)", dot: "#7e8896" },
};

// Pill variant (default): colored tinted bg + border
export function StatusBadge({ color, children }: { color: BadgeColor; children: React.ReactNode }) {
  const s = COLORS[color];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold"
      style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}` }}
    >
      {children}
    </span>
  );
}

// Dot variant: leading colored dot + label (Gentelella .status pattern)
export function StatusDot({ color, children }: { color: BadgeColor; children: React.ReactNode }) {
  const s = COLORS[color];
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: s.color }}>
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: s.dot }} />
      {children}
    </span>
  );
}
