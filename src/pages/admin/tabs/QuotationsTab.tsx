import { FileText, ArrowRight, Download, Send, CheckCircle, XCircle, CircleDollarSign, Clock } from "lucide-react";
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

const WORKFLOW_STEPS = [
  { icon: FileText, label: { ar: "طلب العميل", en: "Request" }, color: C.muted },
  { icon: FileText, label: { ar: "مسودة عرض", en: "Draft" }, color: C.warning },
  { icon: Download, label: { ar: "تصدير PDF", en: "PDF Export" }, color: C.action },
  { icon: Send, label: { ar: "إرسال", en: "Send" }, color: C.info },
  { icon: CheckCircle, label: { ar: "مقبول", en: "Accepted" }, color: C.success },
];

export function QuotationsTab({ lang }: { lang: Lang }) {
  const isRTL = lang === "ar";

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t("quotations", lang)}
        subtitle={lang === "ar"
          ? "إنشاء وإدارة عروض الأسعار وتصديرها — المرحلة 2"
          : "Create, manage, and export customer quotations — Phase 2"}
        icon={<FileText size={15} />}
        actions={<PhaseBadge phase={2} />}
      />

      {/* Metrics strip */}
      <BentoGrid>
        <MetricCard label={t("draftQuotations", lang)}    value={0} accent={C.warning} icon={<Clock size={16} />}        sub={t("comingPhase2", lang)} />
        <MetricCard label={t("sentQuotations", lang)}     value={0} accent={C.info}    icon={<Send size={16} />}         sub={t("comingPhase2", lang)} />
        <MetricCard label={t("acceptedQuotations", lang)} value={0} accent={C.success} icon={<CheckCircle size={16} />}  sub={t("comingPhase2", lang)} />
        <MetricCard label={t("rejectedQuotations", lang)} value={0} accent={C.danger}  icon={<XCircle size={16} />}      sub={t("comingPhase2", lang)} />
        <MetricCard label={t("acceptedValue", lang)}      value="QAR 0" accent={C.brand} icon={<CircleDollarSign size={16} />} size="hero" sub={t("comingPhase2", lang)} />
      </BentoGrid>

      {/* Workflow preview */}
      <div className="rounded-2xl p-5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: C.muted }}>
          {lang === "ar" ? "مسار عمل عرض السعر" : "Quotation Workflow"}
        </p>
        <div className={`flex items-center gap-2 flex-wrap ${isRTL ? "flex-row-reverse" : ""}`}>
          {WORKFLOW_STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <div key={i} className={`flex items-center gap-2 ${isRTL ? "flex-row-reverse" : ""}`}>
                <div
                  className="flex items-center gap-2 px-3 py-2 rounded-lg"
                  style={{ background: C.surface2, border: `1px solid ${C.border}` }}
                >
                  <Icon size={13} style={{ color: step.color }} />
                  <span className="text-xs font-medium" style={{ color: C.muted }}>
                    {step.label[lang]}
                  </span>
                </div>
                {i < WORKFLOW_STEPS.length - 1 && (
                  <ArrowRight size={14} style={{ color: C.mutedDim, transform: isRTL ? "rotate(180deg)" : undefined }} />
                )}
              </div>
            );
          })}
          <div className={`flex items-center gap-2 ${isRTL ? "flex-row-reverse" : ""}`}>
            <ArrowRight size={14} style={{ color: C.mutedDim, transform: isRTL ? "rotate(180deg)" : undefined }} />
            <div
              className="flex items-center gap-2 px-3 py-2 rounded-lg"
              style={{ background: C.surface2, border: `1px solid ${C.danger}33` }}
            >
              <XCircle size={13} style={{ color: C.danger }} />
              <span className="text-xs font-medium" style={{ color: C.muted }}>
                {lang === "ar" ? "مرفوض" : "Rejected"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Coming features */}
      <div className="rounded-2xl p-5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: C.muted }}>
          {lang === "ar" ? "المميزات القادمة في المرحلة 2" : "Features in Phase 2"}
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            lang === "ar" ? "رقم العرض: DIT-CARZIX-QTN-2026-0001" : "Quotation number: DIT-CARZIX-QTN-2026-0001",
            lang === "ar" ? "بيانات العميل الكاملة وبنود المنتجات" : "Full customer details + product line items",
            lang === "ar" ? "سعر الوحدة، الكمية، الخصم لكل بند" : "Unit price, quantity, per-line discount",
            lang === "ar" ? "خصم إجمالي، تاريخ الصلاحية، شروط الدفع" : "Overall discount, validity date, payment terms",
            lang === "ar" ? "تصدير PDF عبر طباعة المتصفح" : "PDF export via browser print",
            lang === "ar" ? "مسودة البريد الإلكتروني جاهزة للنسخ" : "Email draft ready to copy",
            lang === "ar" ? "ربط العرض بطلب الموقع الأصلي" : "Link quotation to original website request",
            lang === "ar" ? "سجل تاريخ التحديثات" : "Status history & audit trail",
          ].map((feature, i) => (
            <div key={i} className="flex items-start gap-2.5 text-sm" style={{ color: C.muted }}>
              <span className="mt-0.5 shrink-0 w-1.5 h-1.5 rounded-full" style={{ background: C.action }} />
              {feature}
            </div>
          ))}
        </div>
      </div>

      {/* Empty quotations table preview */}
      <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
        <div className="px-5 py-3 flex items-center justify-between" style={{ background: C.surface, borderBottom: `1px solid ${C.border}` }}>
          <p className="text-sm font-semibold" style={{ color: C.text }}>{t("recentQuotations", lang)}</p>
          <span className="text-xs font-bold tracking-wider uppercase px-2 py-1 rounded"
            style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}>
            {t("comingPhase2", lang)}
          </span>
        </div>
        <div className="grid text-xs font-bold uppercase tracking-wider px-5 py-2.5" style={{ gridTemplateColumns: "60px 1fr 1fr 110px 90px 90px", color: C.mutedDim, background: C.surface2, borderBottom: `1px solid ${C.border}` }}>
          <span>#</span>
          <span>{lang === "ar" ? "العميل" : "Customer"}</span>
          <span>{lang === "ar" ? "الشركة" : "Company"}</span>
          <span>{lang === "ar" ? "الإجمالي (ريال)" : "Total (QAR)"}</span>
          <span>{lang === "ar" ? "الحالة" : "Status"}</span>
          <span>{lang === "ar" ? "التاريخ" : "Date"}</span>
        </div>
        <div className="flex flex-col items-center justify-center py-12" style={{ background: C.surface }}>
          <FileText size={32} style={{ color: C.border, marginBottom: 12 }} />
          <p className="text-sm" style={{ color: C.muted }}>{t("noQuotationsYet", lang)}</p>
          <p className="text-xs mt-1" style={{ color: C.mutedDim }}>
            {lang === "ar" ? "أنشئ عرض سعرك الأول عبر طلب من صفحة طلبات الأسعار." : "Create your first quotation from a Quote Request in Phase 2."}
          </p>
        </div>
      </div>
    </div>
  );
}
