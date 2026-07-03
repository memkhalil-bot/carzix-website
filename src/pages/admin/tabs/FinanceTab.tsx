import { Wallet, Building, CreditCard, Receipt, TrendingUp, CircleDollarSign, Percent } from "lucide-react";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { BentoGrid } from "@/components/admin/BentoGrid";
import { MetricCard } from "@/components/admin/MetricCard";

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

const EXPENSE_CATEGORIES = [
  { key: "marketing",   label: { ar: "تسويق",    en: "Marketing" } },
  { key: "admin",       label: { ar: "إدارة",     en: "Admin" } },
  { key: "purchases",   label: { ar: "مشتريات",  en: "Purchases" } },
  { key: "shipping",    label: { ar: "شحن",       en: "Shipping" } },
  { key: "customs",     label: { ar: "جمارك",     en: "Customs" } },
  { key: "samples",     label: { ar: "عينات",     en: "Samples" } },
  { key: "commission",  label: { ar: "عمولات",    en: "Commissions" } },
  { key: "other",       label: { ar: "أخرى",      en: "Other" } },
];

const MODULES = [
  {
    icon: Building,
    titleKey: "factoryPayables" as const,
    color: C.danger,
    bg: "rgba(214,57,57,0.06)",
    border: "rgba(214,57,57,0.20)",
    fields: [
      { ar: "اسم المورد / المصنع", en: "Supplier / Factory name" },
      { ar: "رقم الفاتورة", en: "Invoice reference" },
      { ar: "المبلغ الإجمالي", en: "Total amount (QAR)" },
      { ar: "المبلغ المدفوع", en: "Amount paid (QAR)" },
      { ar: "المتبقي (محسوب)", en: "Remaining (calculated)" },
      { ar: "تاريخ الاستحقاق", en: "Due date" },
    ],
  },
  {
    icon: CreditCard,
    titleKey: "paymentsLabel" as const,
    color: C.info,
    bg: "#1565A012",
    border: "#1565A030",
    fields: [
      { ar: "تاريخ الدفع", en: "Payment date" },
      { ar: "المبلغ", en: "Amount (QAR)" },
      { ar: "طريقة الدفع", en: "Method: cash / bank / cheque / other" },
      { ar: "المستحق المرتبط", en: "Linked factory payable" },
      { ar: "ملاحظات", en: "Notes" },
    ],
  },
  {
    icon: Receipt,
    titleKey: "expensesLabel" as const,
    color: C.warning,
    bg: "rgba(212,175,55,0.06)",
    border: "rgba(212,175,55,0.20)",
    fields: [
      { ar: "التاريخ", en: "Date" },
      { ar: "الفئة (8 أنواع)", en: "Category (8 types)" },
      { ar: "الوصف", en: "Description" },
      { ar: "المبلغ", en: "Amount (QAR)" },
      { ar: "طريقة الدفع", en: "Payment method" },
    ],
  },
  {
    icon: TrendingUp,
    titleKey: "profitSummary" as const,
    color: C.success,
    bg: "rgba(47,179,68,0.06)",
    border: "rgba(47,179,68,0.20)",
    fields: [
      { ar: "إيرادات العروض المقبولة", en: "Accepted quotation revenue" },
      { ar: "تكلفة البضاعة", en: "Cost of goods" },
      { ar: "إجمالي المصروفات", en: "Total expenses" },
      { ar: "إجمالي الربح", en: "Gross profit" },
      { ar: "صافي الربح", en: "Net profit" },
      { ar: "نسبة الهامش %", en: "Margin percentage" },
    ],
  },
];

export function FinanceTab({ lang }: { lang: Lang }) {
  return (
    <div className="space-y-6">
      <SectionHeader
        title={t("finance", lang)}
        subtitle={lang === "ar"
          ? "مالية مبسطة: مستحقات المصنع، المدفوعات، المصروفات، الأرباح — المرحلة 4"
          : "Simple operations finance: factory payables, payments, expenses, profit — Phase 4"}
        icon={<Wallet size={15} />}
        actions={<PhaseBadge phase={4} />}
      />

      {/* Summary metrics (all placeholders) */}
      <BentoGrid>
        <MetricCard label={t("expensesTotal", lang)}    value="QAR 0" accent={C.warning} icon={<Receipt size={16} />}          sub={t("comingPhase4", lang)} size="hero" />
        <MetricCard label={t("totalPayables", lang)}    value="QAR 0" accent={C.danger}  icon={<Building size={16} />}         sub={t("comingPhase4", lang)} />
        <MetricCard label={t("revenueLabel", lang)}     value="QAR 0" accent={C.success} icon={<CircleDollarSign size={16} />} sub={t("comingPhase4", lang)} />
        <MetricCard label={t("profitLabel", lang)}      value="QAR 0" accent={C.brand}   icon={<TrendingUp size={16} />}       sub={t("comingPhase4", lang)} />
      </BentoGrid>

      {/* Module cards 2×2 */}
      <div className="grid sm:grid-cols-2 gap-4">
        {MODULES.map((mod) => {
          const Icon = mod.icon;
          return (
            <div
              key={mod.titleKey}
              className="rounded-xl p-5"
              style={{ background: C.surface, border: `1px solid ${C.border}` }}
            >
              <div className="flex items-center gap-3 mb-4">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: mod.bg, border: `1px solid ${mod.border}`, color: mod.color }}
                >
                  <Icon size={16} />
                </span>
                <div>
                  <p className="text-sm font-bold" style={{ color: C.text }}>{t(mod.titleKey, lang)}</p>
                  <p className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: mod.color }}>
                    {t("comingPhase4", lang)}
                  </p>
                </div>
              </div>
              <ul className="space-y-1.5">
                {mod.fields.map((field, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs" style={{ color: C.muted }}>
                    <span className="mt-1 shrink-0 w-1 h-1 rounded-full" style={{ background: mod.color, opacity: 0.5 }} />
                    {field[lang]}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Expense categories */}
      <div className="rounded-xl p-5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: C.muted }}>
          {lang === "ar" ? "فئات المصروفات" : "Expense Categories"}
        </p>
        <div className="flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map((cat) => (
            <span
              key={cat.key}
              className="px-3 py-1.5 rounded-lg text-xs font-medium"
              style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
            >
              {cat.label[lang]}
            </span>
          ))}
        </div>
        <p className="text-xs mt-4" style={{ color: C.mutedDim }}>
          {lang === "ar"
            ? "3 جداول جديدة في قاعدة البيانات: مستحقات المصنع، المدفوعات، المصروفات — مع ترحيل البيانات في المرحلة 4."
            : "3 new database tables: factory_payables, payments, expenses — with migration in Phase 4."}
        </p>
      </div>

      {/* Profit formula */}
      <div
        className="rounded-xl p-5 flex flex-wrap items-center gap-3"
        style={{ background: "#22C55E08", border: `1px solid ${C.success}22` }}
      >
        <div className="flex items-center gap-2">
          <CircleDollarSign size={14} style={{ color: C.success }} />
          <span className="text-sm font-semibold" style={{ color: C.text }}>
            {lang === "ar" ? "الإيرادات" : "Revenue"}
          </span>
        </div>
        <span style={{ color: C.mutedDim }}>−</span>
        <div className="flex items-center gap-2">
          <Building size={14} style={{ color: C.warning }} />
          <span className="text-sm font-semibold" style={{ color: C.text }}>
            {lang === "ar" ? "تكلفة البضاعة" : "Cost of Goods"}
          </span>
        </div>
        <span style={{ color: C.mutedDim }}>−</span>
        <div className="flex items-center gap-2">
          <Receipt size={14} style={{ color: C.warning }} />
          <span className="text-sm font-semibold" style={{ color: C.text }}>
            {lang === "ar" ? "المصروفات" : "Expenses"}
          </span>
        </div>
        <span style={{ color: C.mutedDim }}>=</span>
        <div className="flex items-center gap-2">
          <TrendingUp size={14} style={{ color: C.success }} />
          <span className="text-sm font-bold" style={{ color: C.success }}>
            {lang === "ar" ? "صافي الربح" : "Net Profit"}
          </span>
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <Percent size={14} style={{ color: C.brand }} />
          <span className="text-sm font-bold" style={{ color: C.brand }}>
            {lang === "ar" ? "نسبة الهامش" : "Margin %"}
          </span>
        </div>
      </div>
    </div>
  );
}
