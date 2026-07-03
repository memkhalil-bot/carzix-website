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

const PLACEHOLDER_TABS = new Set<TabId>(["customers", "finance"]);

// Gentelella nav-link pattern: 32px min-height, icon 50% opacity, active = full opacity + primary tint
function NavButton({
  id, lang, active, onClick,
}: { id: TabId; lang: Lang; active: boolean; onClick: () => void }) {
  const Icon = NAV_ICONS[id];
  const isRTL = lang === "ar";
  const isPlaceholder = PLACEHOLDER_TABS.has(id);
  return (
    <button
      onClick={onClick}
      className={`relative w-full flex items-center gap-2.5 px-3 py-1.5 rounded text-[13px] transition-colors duration-100 min-h-[32px] mb-px ${isRTL ? "flex-row-reverse text-right" : "text-left"}`}
      style={
        active
          ? { background: C.sidebarActive, color: C.sidebarTextActive, fontWeight: 500 }
          : { color: isPlaceholder ? "rgba(123,143,163,0.45)" : C.sidebarText }
      }
      onMouseEnter={(e) => {
        if (!active) {
          e.currentTarget.style.background = C.sidebarHover;
          e.currentTarget.style.color = C.sidebarTextHover;
        }
      }}
      onMouseLeave={(e) => {
        if (!active) {
          e.currentTarget.style.background = "transparent";
          e.currentTarget.style.color = isPlaceholder ? "rgba(123,143,163,0.45)" : C.sidebarText;
        }
      }}
    >
      {/* Active rail indicator */}
      {active && (
        <span
          className="absolute top-1 bottom-1 w-0.5 rounded-full"
          style={{ background: C.action, [isRTL ? "right" : "left"]: 0 }}
        />
      )}
      <Icon size={16} className="shrink-0" style={{ opacity: active ? 0.85 : 0.5 }} />
      <span>{t(NAV_LABEL_KEYS[id], lang)}</span>
      {isPlaceholder && !active && (
        <span
          className="ms-auto shrink-0 text-[9px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded"
          style={{ color: "rgba(123,143,163,0.5)", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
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
    <nav className="flex-1 py-2 overflow-y-auto" style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}>
      {NAV_GROUPS.map((group) => (
        <div key={group.titleKey} className="px-2 mb-2">
          <p
            className={`text-[10px] font-semibold uppercase tracking-[0.5px] py-4 pb-1 px-3 ${isRTL ? "text-right" : "text-left"}`}
            style={{ color: "rgba(123,143,163,0.5)" }}
          >
            {t(group.titleKey, lang)}
          </p>
          <div>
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
    <div
      className="flex items-center gap-2.5 px-4 shrink-0"
      style={{ height: 56, borderBottom: `1px solid ${C.sidebarBorder}`, flexDirection: isRTL ? "row-reverse" : "row" }}
    >
      <div
        className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
        style={{ background: C.brand }}
      >
        <span className="text-black font-black text-[11px]">CZ</span>
      </div>
      <span className="font-semibold text-[15px] tracking-[-0.2px]" style={{ color: "#ffffff", letterSpacing: "-0.2px" }}>
        CARZIX
      </span>
    </div>
  );
}

function SidebarLogout({ lang, onLogout }: { lang: Lang; onLogout: () => void }) {
  const isRTL = lang === "ar";
  return (
    <div className="p-2 shrink-0" style={{ borderTop: `1px solid ${C.sidebarBorder}` }}>
      <button
        onClick={onLogout}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded text-[13px] transition-colors ${isRTL ? "flex-row-reverse text-right" : "text-left"}`}
        style={{ color: C.sidebarText }}
        onMouseEnter={(e) => { e.currentTarget.style.color = "#fca5a5"; e.currentTarget.style.background = C.sidebarHover; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = C.sidebarText; e.currentTarget.style.background = "transparent"; }}
      >
        <LogOut size={16} style={{ opacity: 0.5 }} /> {t("logout", lang)}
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
  if (variant === "mobile") {
    return (
      <div className="flex flex-col h-full" style={{ background: C.sidebar }}>
        <SidebarLogo lang={lang} />
        <SidebarNav lang={lang} tab={tab} setTab={setTab} />
        <SidebarLogout lang={lang} onLogout={onLogout} />
      </div>
    );
  }

  // RTL fix: rely on dir="rtl" on the flex parent to push sidebar right.
  // The parent AdminLayout sets dir={isRTL ? "rtl" : "ltr"} on the outer flex container.
  // With dir="rtl", flex-start is on the RIGHT, so the first DOM child (this aside) appears
  // on the right side — exactly where Arabic sidebar belongs. No manual `order` needed.
  return (
    <aside
      className="hidden lg:flex flex-col w-64 shrink-0"
      style={{
        background: C.sidebar,
        // Separator border on the inner edge (between sidebar and content)
        borderInlineEnd: `1px solid ${C.sidebarBorder}`,
      }}
    >
      <SidebarLogo lang={lang} />
      <SidebarNav lang={lang} tab={tab} setTab={setTab} />
      <SidebarLogout lang={lang} onLogout={onLogout} />
    </aside>
  );
}
