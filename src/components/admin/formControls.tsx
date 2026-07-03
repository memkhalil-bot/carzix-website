import type { ReactNode, CSSProperties } from "react";
import { C } from "./theme";

// Gentelella-style: white bg, 1px #e6e7eb border, 4px radius, 36px height
export function inputStyle(): CSSProperties {
  return {
    background: C.surface,
    border: `1px solid ${C.border}`,
    borderRadius: 4,
    padding: "7px 12px",
    color: C.text,
    fontSize: 13,
    width: "100%",
    outline: "none",
    height: 36,
    lineHeight: "1.4286",
    transition: "border-color 150ms, box-shadow 150ms",
  };
}

export function LabelEl({ children }: { children: ReactNode }) {
  return (
    <label className="block text-xs font-medium mb-1.5" style={{ color: C.text }}>
      {children}
    </label>
  );
}
