import {
  LayoutDashboard, Package, MessageSquare, ClipboardList, Settings, LogOut, BarChart3,
  FileText, Tag, Users2, Building2, Wallet,
} from "lucide-react";
import { C } from "./theme";
import type { Lang } from "./theme";
import { t, T } from "./i18n";

export const NAV_IDS = [
  "overview", "requests", "quotations",
  "products", "price_list",
  "customers", "public_clients",
  "finance",
  "analytics", "messages", "system",
] as const;
export type TabId = typeof NAV_IDS[number];

const NAV_ICONS: Record<TabId, React.ElementType> = {
  overview:       LayoutDashboard,
  requests:       ClipboardList,
  quotations:     FileText,
  products:       Package,
  price_list:     Tag,
  customers:      Users2,
  public_clients: Building2,
  finance:        Wallet,
  analytics:      BarChart3,
  messages:       MessageSquare,
  system:         Settings,
};

const NAV_LABEL_KEYS: Record<TabId, keyof typeof T> = {
  overview:       "overview",
  requests:       "requests",
  quotations:     "quotations",
  products:       "products",
  price_list:     "price_list",
  customers:      "customers",
  public_clients: "public_clients",
  finance:        "finance",
  analytics:      "analyticsTab",
  messages:       "messages",
  system:         "system",
};

const NAV_GROUPS: { titleKey: keyof typeof T; ids: TabId[] }[] = [
  { titleKey: "navSales",     ids: ["overview", "requests", "quotations"] },
  { titleKey: "navCatalog",   ids: ["products", "price_list"] },
  { titleKey: "navCustomers", ids: ["customers", "public_clients"] },
  { titleKey: "navFinance",   ids: ["finance"] },
  { titleKey: "navAdmin",     ids: ["analytics", "messages", "system"] },
];

const PLACEHOLDER_TABS = new Set<TabId>(["quotations", "price_list", "customers", "finance"]);

function NavButton({
  id, lang, active, onClick,
}: { id: TabId; lang: Lang; active: boolean; onClick: () => void }) {
  const Icon = NAV_ICONS[id];
  const isRTL = lang === "ar";
  const isPlaceholder = PLACEHOLDER_TABS.has(id);
  return (
    <button
      onClick={onClick}
      className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 ${isRTL ? "flex-row-reverse text-right" : "text-left"}`}
      style={
        active
          ? { background: C.actionDim, color: C.text }
          : { color: isPlaceholder ? C.mutedDim : C.muted, border: "1px solid transparent" }
      }
      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = C.surface2; }}
      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
    >
      {active && (
        <span
          className="absolute top-1.5 bottom-1.5 w-[3px] rounded-full"
          style={{ background: C.goldHi, [isRTL ? "right" : "left"]: 0 }}
        />
      )}
      <span
        className="flex items-center justify-center w-7 h-7 rounded-md shrink-0 transition-colors duration-150"
        style={active ? { background: C.brand, color: "#000000" } : { background: "transparent", color: isPlaceholder ? C.mutedDim : C.mutedDim }}
      >
        <Icon size={15} />
      </span>
      <span className={active ? "font-semibold" : ""}>{t(NAV_LABEL_KEYS[id], lang)}</span>
      {isPlaceholder && !active && (
        <span
          className="ml-auto shrink-0 text-[9px] font-bold tracking-widest uppercase px-1.5 py-0.5 rounded"
          style={{ color: C.mutedDim, background: C.surface2, border: `1px solid ${C.border}` }}
        >
          {lang === "ar" ? "قريباً" : "Soon"}
        </span>
      )}
    </button>
  );
}

function SidebarNav({ lang, tab, setTab }: { lang: Lang; tab: TabId; setTab: (id: TabId) => void }) {
  const isRTL = lang === "ar";
  return (
    <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
      {NAV_GROUPS.map((group) => (
        <div key={group.titleKey}>
          <p
            className={`text-[9.5px] font-bold uppercase tracking-widest mb-1.5 px-3 ${isRTL ? "text-right" : "text-left"}`}
            style={{ color: C.mutedDim }}
          >
            {t(group.titleKey, lang)}
          </p>
          <div className="space-y-0.5">
            {group.ids.map((id) => (
              <NavButton key={id} id={id} lang={lang} active={tab === id} onClick={() => setTab(id)} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SidebarLogo({ lang }: { lang: Lang }) {
  const isRTL = lang === "ar";
  return (
    <div className="p-5" style={{ borderBottom: `1px solid ${C.border}` }}>
      <div className={`flex items-center gap-2.5 ${isRTL ? "flex-row-reverse" : ""}`}>
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: C.brand, boxShadow: `0 0 0 1px ${C.goldHi}55` }}
        >
          <span className="text-black font-black text-xs">CZ</span>
        </div>
        <span className="font-black tracking-widest text-sm uppercase" style={{ color: C.text }}>CARZIX</span>
      </div>
      <p className="text-xs mt-1.5 tracking-wider" style={{ color: C.muted }}>
        {t("adminPanel", lang)}
      </p>
    </div>
  );
}

function SidebarLogout({ lang, onLogout }: { lang: Lang; onLogout: () => void }) {
  const isRTL = lang === "ar";
  return (
    <div className="p-3" style={{ borderTop: `1px solid ${C.border}` }}>
      <button
        onClick={onLogout}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${isRTL ? "flex-row-reverse text-right" : "text-left"}`}
        style={{ color: C.muted }}
        onMouseEnter={(e) => { e.currentTarget.style.color = "#FCA5A5"; e.currentTarget.style.background = C.surface2; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = C.muted; e.currentTarget.style.background = "transparent"; }}
      >
        <LogOut size={16} /> {t("logout", lang)}
      </button>
    </div>
  );
}

interface AdminSidebarProps {
  lang: Lang;
  tab: TabId;
  setTab: (id: TabId) => void;
  onLogout: () => void;
  variant?: "desktop" | "mobile";
}

export function AdminSidebar({ lang, tab, setTab, onLogout, variant = "desktop" }: AdminSidebarProps) {
  const isRTL = lang === "ar";

  if (variant === "mobile") {
    return (
      <div className="flex flex-col h-full" style={{ background: C.sidebar }}>
        <SidebarLogo lang={lang} />
        <SidebarNav lang={lang} tab={tab} setTab={setTab} />
        <SidebarLogout lang={lang} onLogout={onLogout} />
      </div>
    );
  }

  return (
    <aside
      className="hidden lg:flex flex-col w-64 shrink-0"
      style={{
        background: C.sidebar,
        borderRight: isRTL ? "none" : `1px solid ${C.border}`,
        borderLeft:  isRTL ? `1px solid ${C.border}` : "none",
        order: isRTL ? 1 : 0,
      }}
    >
      <SidebarLogo lang={lang} />
      <SidebarNav lang={lang} tab={tab} setTab={setTab} />
      <SidebarLogout lang={lang} onLogout={onLogout} />
    </aside>
  );
}
