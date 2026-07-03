// ── Phase 4 — Gentelella-inspired light enterprise theme ──
// Source: gentelella-master/src/scss/v4/_tokens.scss (light mode tokens)
// Sidebar stays dark (#1a2332) — Gentelella DNA: dark sidebar + light content shell
// Primary: CARZIX blue #0F4C75 replaces Gentelella teal as brand primary
// Gold #D4AF37: accent only — logo, sidebar logo bg, primary CTA

export const C = {
  // ── Page / card backgrounds ──────────────────────────────────
  bg:        "#f5f7fb",  // Gentelella --body-bg
  surface:   "#ffffff",  // Gentelella --bg-surface (card bg)
  surface2:  "#f9fafb",  // Gentelella --bg-surface-secondary (table th, toolbar)

  // ── Sidebar — stays dark (enterprise ERP DNA) ─────────────
  sidebar:           "#1a2332",
  sidebarHover:      "rgba(255,255,255,0.04)",
  sidebarActive:     "rgba(15,76,117,0.12)",
  sidebarBorder:     "rgba(255,255,255,0.06)",
  sidebarText:       "#7b8fa3",
  sidebarTextHover:  "#c5d0dc",
  sidebarTextActive: "#ffffff",

  // ── Borders ───────────────────────────────────────────────
  border:      "#e6e7eb",  // Gentelella --border-color
  borderHi:    "#d0d3d8",
  borderLight: "#eff0f3",  // Gentelella --border-color-light

  // ── Text ──────────────────────────────────────────────────
  text:     "#1e2633",  // Gentelella --text
  muted:    "#626d7d",  // Gentelella --text-secondary
  mutedDim: "#7e8896",  // Gentelella --text-muted

  // ── CARZIX primary ────────────────────────────────────────
  action:    "#0F4C75",
  actionHi:  "#1565A0",
  actionDim: "rgba(15,76,117,0.06)",

  // ── Semantic ──────────────────────────────────────────────
  success: "#2fb344",
  warning: "#f59f00",
  danger:  "#d63939",
  info:    "#066fd1",

  // ── Gold accent ───────────────────────────────────────────
  brand:      "#D4AF37",
  goldHi:     "#E5C158",
  goldDim:    "rgba(212,175,55,0.08)",
  goldBorder: "rgba(212,175,55,0.30)",

  // ── Shadow ────────────────────────────────────────────────
  shadow: "0 0 0 1px rgba(30,38,51,0.06), rgba(30,38,51,0.04) 0 2px 4px 0",
} as const;

export type Lang = "ar" | "en";
