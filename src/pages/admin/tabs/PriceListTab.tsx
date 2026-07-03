import { Tag, Package, DollarSign, Percent, CheckCircle, Building2 } from "lucide-react";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { SectionHeader } from "@/components/admin/SectionHeader";

function PhaseBadge({ phase }: { phase: number }) {
  return (
    <span
      className="px-2.5 py-1 rounded text-xs font-bold tracking-wider uppercase"
      style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}55` }}
    >
      Phase {phase}
    </span>
  );
}

const COLUMNS = [
  { label: { ar: "اسم المنتج", en: "Product Name" }, width: "1fr" },
  { label: { ar: "الحجم / الوحدة", en: "Size / Unit" }, width: "80px" },
  { label: { ar: "الفئة", en: "Category" }, width: "100px" },
  { label: { ar: "سعر التكلفة", en: "Cost (QAR)" }, width: "100px" },
  { label: { ar: "سعر البيع", en: "Selling (QAR)" }, width: "100px" },
  { label: { ar: "سعر B2B", en: "B2B (QAR)" }, width: "100px" },
  { label: { ar: "الهامش %", en: "Margin %" }, width: "80px" },
  { label: { ar: "نشط", en: "Active" }, width: "60px" },
];

const SAMPLE_ROWS = [
  ["Premium Foam Shampoo", "5L", "Car Shampoo", "—", "—", "—", "—", "●"],
  ["Tire Shine Gel", "1L", "Tire Care", "—", "—", "—", "—", "●"],
  ["Interior Cleaner Pro", "500ml", "Interior", "—", "—", "—", "—", "●"],
  ["Engine Degreaser", "5L", "Engine", "—", "—", "—", "—", "●"],
];

export function PriceListTab({ lang }: { lang: Lang }) {
  return (
    <div className="space-y-6">
      <SectionHeader
        title={t("price_list", lang)}
        subtitle={lang === "ar"
          ? "قائمة أسعار B2B الداخلية — منفصلة عن منتجات الموقع — المرحلة 3"
          : "Internal B2B pricing — separate from public Products — Phase 3"}
        icon={<Tag size={15} />}
        actions={<PhaseBadge phase={3} />}
      />

      {/* Distinction note */}
      <div
        className="flex items-start gap-3 p-4 rounded-xl"
        style={{ background: C.actionDim, border: `1px solid ${C.action}44` }}
      >
        <Building2 size={16} style={{ color: C.action, flexShrink: 0, marginTop: 1 }} />
        <div>
          <p className="text-sm font-semibold mb-1" style={{ color: C.text }}>
            {lang === "ar" ? "هذا ليس قائمة المنتجات العامة" : "This is not the public Products list"}
          </p>
          <p className="text-xs leading-relaxed" style={{ color: C.muted }}>
            {lang === "ar"
              ? "قائمة الأسعار للاستخدام الداخلي فقط في لوحة التحكم. يستخدمها مولد عروض الأسعار لتحديد الأسعار الافتراضية. المنتجات العامة والتفاصيل الموجهة للعملاء تُدار في قسم المنتجات بشكل منفصل."
              : "The Price List is internal-only, used by the Quotation Generator to set default prices. Public products and customer-facing details are managed separately in the Products tab."}
          </p>
        </div>
      </div>

      {/* Features coming */}
      <div className="grid sm:grid-cols-2 gap-4">
        {[
          {
            icon: Package,
            title: lang === "ar" ? "إدارة المنتجات B2B" : "B2B Product Management",
            items: [
              lang === "ar" ? "اسم المنتج والحجم والفئة" : "Product name, size, category",
              lang === "ar" ? "سعر التكلفة (سري)" : "Cost price (confidential)",
              lang === "ar" ? "سعر البيع الافتراضي" : "Default selling price",
              lang === "ar" ? "الحد الأدنى للسعر" : "Minimum price floor",
            ],
          },
          {
            icon: DollarSign,
            title: lang === "ar" ? "تسعير متعدد المستويات" : "Tiered Pricing",
            items: [
              lang === "ar" ? "سعر B2B للشركات" : "B2B price for companies",
              lang === "ar" ? "العملة: ريال قطري" : "Currency: QAR",
              lang === "ar" ? "حالة نشط / غير نشط" : "Active / inactive toggle",
              lang === "ar" ? "ربط اختياري بمنتجات الموقع" : "Optional link to public product",
            ],
          },
          {
            icon: Percent,
            title: lang === "ar" ? "حساب الهامش" : "Margin Calculation",
            items: [
              lang === "ar" ? "هامش الربح التلقائي" : "Auto-calculated margin %",
              lang === "ar" ? "حد الخصم القابل للتطبيق" : "Discount floor enforcement",
              lang === "ar" ? "تحذير عند البيع بأقل من التكلفة" : "Alert when below cost",
              lang === "ar" ? "تاريخ آخر تحديث" : "Last updated timestamp",
            ],
          },
          {
            icon: CheckCircle,
            title: lang === "ar" ? "تكامل مع مولد العروض" : "Quotation Generator Integration",
            items: [
              lang === "ar" ? "اختيار منتج من القائمة مباشرة" : "Pick products directly in quotations",
              lang === "ar" ? "السعر الافتراضي يُملأ تلقائياً" : "Default price auto-filled",
              lang === "ar" ? "تطبيق الخصومات بسهولة" : "Apply discounts easily",
              lang === "ar" ? "عرض هامش الربح في الوقت الفعلي" : "Live margin display per line",
            ],
          },
        ].map((card, i) => {
          const Icon = card.icon;
          return (
            <div key={i} className="rounded-xl p-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <div className="flex items-center gap-2.5 mb-3">
                <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: C.surface2, color: C.action }}>
                  <Icon size={14} />
                </span>
                <p className="text-sm font-semibold" style={{ color: C.text }}>{card.title}</p>
              </div>
              <ul className="space-y-1.5">
                {card.items.map((item, j) => (
                  <li key={j} className="flex items-start gap-2 text-xs" style={{ color: C.muted }}>
                    <span className="mt-1 shrink-0 w-1 h-1 rounded-full" style={{ background: C.mutedDim }} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Table preview with ghost rows */}
      <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
        <div className="px-5 py-3 flex items-center justify-between" style={{ background: C.surface, borderBottom: `1px solid ${C.border}` }}>
          <p className="text-sm font-semibold" style={{ color: C.text }}>
            {lang === "ar" ? "معاينة القائمة" : "Price List Preview"}
          </p>
          <span className="text-xs font-bold tracking-wider uppercase px-2 py-1 rounded"
            style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}>
            {t("comingPhase3", lang)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: C.surface2 }}>
                {COLUMNS.map((col) => (
                  <th
                    key={col.label.en}
                    style={{
                      padding: "8px 14px", textAlign: "left", fontWeight: 700,
                      fontSize: 10, letterSpacing: ".08em", textTransform: "uppercase",
                      color: C.mutedDim, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap",
                    }}
                  >
                    {col.label[lang]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SAMPLE_ROWS.map((row, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${C.border}`, opacity: 0.35 }}>
                  {row.map((cell, j) => (
                    <td key={j} style={{ padding: "9px 14px", color: j === 0 ? C.text : C.muted }}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td colSpan={COLUMNS.length} style={{ padding: "16px 14px", textAlign: "center", color: C.mutedDim, fontSize: 12 }}>
                  {lang === "ar" ? "أسعار الموقع الحالية غير مرتبطة بهذه القائمة حتى المرحلة 3." : "Current public product prices are not linked to this list until Phase 3."}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
