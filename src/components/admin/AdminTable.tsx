import type { ReactNode } from "react";
import { Loader2, AlertTriangle } from "lucide-react";
import { C } from "./theme";
import type { Lang } from "./theme";

// Gentelella table pattern: compact density, light surface-2 th, thin row dividers
export function Th({ children, lang }: { children: ReactNode; lang: Lang }) {
  return (
    <th
      className={`px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.3px] ${lang === "ar" ? "text-right" : "text-left"}`}
      style={{ color: C.mutedDim, background: C.surface2, borderBottom: `1px solid ${C.border}` }}
    >
      {children}
    </th>
  );
}

export function Td({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <td
      className={`px-4 py-2 text-sm align-middle ${className}`}
      style={{ color: C.muted, borderBottom: `1px solid ${C.borderLight}` }}
    >
      {children}
    </td>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}`, background: C.surface, boxShadow: C.shadow }}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">{children}</table>
      </div>
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div
      className="flex items-center justify-center py-14 px-6 rounded-lg text-sm text-center"
      style={{ background: C.surface, border: `1px dashed ${C.border}`, color: C.mutedDim }}
    >
      {message}
    </div>
  );
}

export function LoadingState() {
  return (
    <div className="flex justify-center py-14">
      <Loader2 size={26} style={{ color: C.action }} className="animate-spin" />
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div
      className="flex items-center gap-3 py-4 px-5 rounded-lg text-sm"
      style={{ background: "rgba(214,57,57,0.06)", border: `1px solid rgba(214,57,57,0.20)`, color: C.danger }}
    >
      <AlertTriangle size={16} className="shrink-0" />
      <span>{message}</span>
    </div>
  );
}
