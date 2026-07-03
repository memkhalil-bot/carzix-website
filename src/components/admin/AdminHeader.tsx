import { useState } from "react";
import { Menu, LogOut, ChevronDown, User } from "lucide-react";
import { C } from "./theme";
import type { Lang } from "./theme";
import { t } from "./i18n";

interface AdminHeaderProps {
  lang: Lang;
  setLang: (l: Lang) => void;
  title: string;
  mobileOpen: boolean;
  setMobileOpen: (v: boolean) => void;
  onLogout: () => void;
  userEmail?: string | null;
}

function initialsFromEmail(email?: string | null): string {
  if (!email) return "A";
  const name = email.split("@")[0];
  return name.slice(0, 2).toUpperCase();
}

// Gentelella topbar: 56px height, white/frosted bg, border-bottom, search + right actions
export function AdminHeader({ lang, setLang, title, mobileOpen, setMobileOpen, onLogout, userEmail }: AdminHeaderProps) {
  const isRTL = lang === "ar";
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-30 flex items-center justify-between px-5 shrink-0"
      style={{
        height: 48,
        background: "rgba(255,255,255,0.92)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      {/* Left: mobile toggle + page title */}
      <div className={`flex items-center gap-3 min-w-0 ${isRTL ? "flex-row-reverse" : ""}`}>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="lg:hidden flex items-center justify-center w-8 h-8 rounded shrink-0 transition-colors"
          style={{ color: C.mutedDim, background: "transparent" }}
          onMouseEnter={(e) => { e.currentTarget.style.background = C.surface2; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          aria-label="Toggle navigation"
        >
          <Menu size={18} />
        </button>
        <h1 className="text-[14px] font-semibold truncate" style={{ color: C.text }}>{title}</h1>
      </div>

      {/* Right: date + lang toggle + avatar */}
      <div className={`flex items-center gap-1 ${isRTL ? "flex-row-reverse" : ""}`}>
        <span className="text-xs hidden md:block me-2" style={{ color: C.mutedDim }}>
          {new Date().toLocaleDateString(lang === "ar" ? "ar-SA" : "en-GB", {
            day: "numeric", month: "short", year: "numeric",
          })}
        </span>

        {/* Language toggle */}
        <button
          onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          className="flex items-center justify-center h-8 px-3 rounded text-[12px] font-semibold tracking-wider transition-colors"
          style={{ color: C.mutedDim, border: `1px solid ${C.border}`, background: C.surface }}
          onMouseEnter={(e) => { e.currentTarget.style.color = C.text; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = C.mutedDim; }}
        >
          {lang === "ar" ? "EN" : "AR"}
        </button>

        {/* Avatar + dropdown */}
        <div className="relative ms-1">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-1.5 py-1 rounded transition-colors ${isRTL ? "flex-row-reverse" : ""}`}
            style={{ background: menuOpen ? C.surface2 : "transparent", border: `1px solid ${menuOpen ? C.border : "transparent"}` }}
          >
            <span
              className="flex items-center justify-center w-7 h-7 rounded-full text-[10px] font-bold shrink-0"
              style={{ background: `linear-gradient(135deg, ${C.action}, ${C.actionHi})`, color: "#fff" }}
            >
              {initialsFromEmail(userEmail)}
            </span>
            <ChevronDown size={13} style={{ color: C.mutedDim, transform: menuOpen ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.15s" }} className="hidden sm:block" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div
                className={`absolute z-50 mt-2 w-56 rounded-lg shadow-lg py-1 ${isRTL ? "left-0" : "right-0"}`}
                style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: "0 8px 24px rgba(30,38,51,0.10)" }}
              >
                <div className="px-4 py-2.5" style={{ borderBottom: `1px solid ${C.borderLight}` }}>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.5px] mb-0.5 flex items-center gap-1.5" style={{ color: C.mutedDim }}>
                    <User size={10} /> {t("myAccount", lang)}
                  </p>
                  <p className="text-xs truncate" style={{ color: C.text }}>
                    {userEmail ?? t("signedInAs", lang)}
                  </p>
                </div>
                <button
                  onClick={() => { setMenuOpen(false); onLogout(); }}
                  className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium transition-colors ${isRTL ? "flex-row-reverse text-right" : "text-left"}`}
                  style={{ color: C.danger }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(214,57,57,0.06)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                >
                  <LogOut size={14} /> {t("logout", lang)}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
