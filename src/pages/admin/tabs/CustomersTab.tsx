import { Users2, Globe, Building2, ArrowRight, UserCircle, Phone, Mail, MapPin, Briefcase } from "lucide-react";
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

const PIPELINE_STAGES = [
  { key: "lead",   label: { ar: "محتمل",   en: "Lead" },   color: C.muted,   bg: C.surface2 },
  { key: "quoted", label: { ar: "مسعّر",   en: "Quoted" }, color: C.warning, bg: "rgba(212,175,55,0.06)" },
  { key: "active", label: { ar: "نشط",     en: "Active" }, color: C.success, bg: "rgba(47,179,68,0.06)" },
];

const LOST_STAGE = { key: "lost", label: { ar: "خاسر", en: "Lost" }, color: C.danger, bg: "rgba(214,57,57,0.06)" };

const CRM_FIELDS = [
  { icon: UserCircle, label: { ar: "اسم جهة الاتصال",     en: "Contact Name" } },
  { icon: Building2,  label: { ar: "اسم الشركة",          en: "Company Name" } },
  { icon: Phone,      label: { ar: "الهاتف",               en: "Phone" } },
  { icon: Mail,       label: { ar: "البريد الإلكتروني",    en: "Email" } },
  { icon: MapPin,     label: { ar: "المدينة",              en: "City" } },
  { icon: Briefcase,  label: { ar: "نوع النشاط التجاري",   en: "Business Type" } },
  { icon: Globe,      label: { ar: "المصدر",               en: "Source" } },
  { icon: Users2,     label: { ar: "ملاحظات داخلية",       en: "Internal Notes" } },
];

export function CustomersTab({ lang }: { lang: Lang }) {
  const isRTL = lang === "ar";

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t("customers", lang)}
        subtitle={lang === "ar"
          ? "إدارة العملاء المحتملين والعملاء الفعليين — منفصل عن عملاء الموقع — المرحلة 5"
          : "Manage leads and actual customers — separate from Public Clients — Phase 5"}
        icon={<Users2 size={15} />}
        actions={<PhaseBadge phase={5} />}
      />

      {/* Critical distinction */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div
          className="rounded-xl p-4"
          style={{ background: C.surface, border: `1px solid ${C.border}` }}
        >
          <div className="flex items-center gap-2.5 mb-3">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: C.goldDim, color: C.brand }}>
              <Globe size={14} />
            </span>
            <p className="text-sm font-semibold" style={{ color: C.text }}>
              {lang === "ar" ? "عملاء الموقع" : "Public Clients"}
            </p>
          </div>
          <p className="text-xs leading-relaxed mb-3" style={{ color: C.muted }}>
            {lang === "ar"
              ? "شركات الموقع التي تظهر شعاراتها في شريط الثقة العام. يتم إدارتها من تبويب «عملاء الموقع»."
              : "Companies whose logos appear in the public trust strip on the website. Managed in the Public Clients tab."}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[lang === "ar" ? "شعار الشركة" : "Company Logo",
              lang === "ar" ? "رابط الموقع" : "Website URL",
              lang === "ar" ? "ترتيب العرض" : "Display Order",
              lang === "ar" ? "ظاهر / مخفي" : "Show / Hide"].map((t) => (
              <span key={t} className="text-[10px] px-2 py-0.5 rounded"
                style={{ background: C.surface2, color: C.mutedDim, border: `1px solid ${C.border}` }}>
                {t}
              </span>
            ))}
          </div>
        </div>

        <div
          className="rounded-xl p-4"
          style={{ background: C.surface, border: `1px solid ${C.action}33` }}
        >
          <div className="flex items-center gap-2.5 mb-3">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: C.actionDim, color: C.action }}>
              <Users2 size={14} />
            </span>
            <p className="text-sm font-semibold" style={{ color: C.text }}>
              {lang === "ar" ? "قاعدة العملاء (CRM)" : "Customers CRM"}
            </p>
          </div>
          <p className="text-xs leading-relaxed mb-3" style={{ color: C.muted }}>
            {lang === "ar"
              ? "قاعدة بيانات المبيعات الداخلية: العملاء المحتملون والعملاء الفعليون. لا تُعرض على الموقع إطلاقاً."
              : "Internal sales database: leads and actual customers. Never exposed on the public website."}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[lang === "ar" ? "بيانات الاتصال" : "Contact Data",
              lang === "ar" ? "سجل الطلبات" : "Request History",
              lang === "ar" ? "حالة العميل" : "Customer Status",
              lang === "ar" ? "ملاحظات داخلية" : "Internal Notes"].map((t) => (
              <span key={t} className="text-[10px] px-2 py-0.5 rounded"
                style={{ background: C.actionDim, color: C.action, border: `1px solid ${C.action}44` }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* CRM Pipeline */}
      <div className="rounded-xl p-5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: C.muted }}>
          {lang === "ar" ? "مسار العميل" : "Customer Pipeline"}
        </p>
        <div className={`flex items-center gap-3 flex-wrap ${isRTL ? "flex-row-reverse" : ""}`}>
          {PIPELINE_STAGES.map((stage, i) => (
            <div key={stage.key} className={`flex items-center gap-3 ${isRTL ? "flex-row-reverse" : ""}`}>
              <div
                className="px-4 py-2.5 rounded-lg text-center min-w-[90px]"
                style={{ background: stage.bg, border: `1px solid ${stage.color}33` }}
              >
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: stage.color }}>
                  {stage.label[lang]}
                </p>
                <p className="text-lg font-black mt-0.5" style={{ color: stage.color }}>0</p>
              </div>
              {i < PIPELINE_STAGES.length - 1 && (
                <ArrowRight size={16} style={{ color: C.mutedDim, transform: isRTL ? "rotate(180deg)" : undefined }} />
              )}
            </div>
          ))}
          <div className={`flex items-center gap-3 ${isRTL ? "flex-row-reverse" : ""}`}>
            <span style={{ color: C.mutedDim, fontSize: 10 }}>— {lang === "ar" ? "أو" : "or"} —</span>
            <div
              className="px-4 py-2.5 rounded-lg text-center min-w-[90px]"
              style={{ background: LOST_STAGE.bg, border: `1px solid ${LOST_STAGE.color}33` }}
            >
              <p className="text-xs font-bold uppercase tracking-wider" style={{ color: LOST_STAGE.color }}>
                {LOST_STAGE.label[lang]}
              </p>
              <p className="text-lg font-black mt-0.5" style={{ color: LOST_STAGE.color }}>0</p>
            </div>
          </div>
        </div>
      </div>

      {/* Fields preview */}
      <div className="rounded-xl p-5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <p className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: C.muted }}>
          {lang === "ar" ? "الحقول القادمة في المرحلة 5" : "Fields coming in Phase 5"}
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CRM_FIELDS.map((field) => {
            const Icon = field.icon;
            return (
              <div
                key={field.label.en}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg"
                style={{ background: C.surface2, border: `1px solid ${C.border}` }}
              >
                <Icon size={13} style={{ color: C.mutedDim, flexShrink: 0 }} />
                <span className="text-xs" style={{ color: C.muted }}>{field.label[lang]}</span>
              </div>
            );
          })}
        </div>
        <p className="text-xs mt-4" style={{ color: C.mutedDim }}>
          {lang === "ar"
            ? "في المرحلة 5، زر «تحويل إلى عميل» في طلبات الأسعار سيملأ هذا القسم تلقائياً."
            : "In Phase 5, the \"Convert to Customer\" button in Quote Requests will auto-fill this module."}
        </p>
      </div>
    </div>
  );
}
