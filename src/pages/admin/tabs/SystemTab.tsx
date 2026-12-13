import { EmployeesPanel } from "./EmployeesPanel";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { inputStyle } from "@/components/admin/formControls";
import { emptyCompany, useCompanySettings } from "@/components/admin/CommercialDocument";
import type { ReactNode } from "react";
import { Globe, Tag, Database, ShieldCheck, ClipboardList, Settings } from "lucide-react";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { AdminCard } from "@/components/admin/AdminCard";
import { SectionHeader } from "@/components/admin/SectionHeader";

function InfoRow({ icon, label, value, valueAccent }: { icon: ReactNode; label: string; value: ReactNode; valueAccent?: boolean }) {
  return (
    <div className="flex items-start gap-4 py-4" style={{ borderBottom: `1px solid ${C.border}` }}>
      <div className="flex items-center justify-center w-9 h-9 rounded-lg shrink-0" style={{ background: C.surface2, color: C.action }}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: C.muted }}>{label}</p>
        <p className="text-sm" style={{ color: valueAccent ? C.action : C.text }}>{value}</p>
      </div>
    </div>
  );
}

export function SystemTab({ lang }: { lang: Lang }) {
  return (
    <div>
      <SectionHeader title={t("systemTitle", lang)} subtitle={t("systemSubtitle", lang)} icon={<Settings size={15} />} />
      <AdminCard style={{ maxWidth: 640 }}>
        <InfoRow
          icon={<Globe size={16} />}
          label={t("publicSiteStatus", lang)}
          value={<StatusBadge color="green">{t("live", lang)}</StatusBadge>}
        />
        <InfoRow
          icon={<Tag size={16} />}
          label={t("dashboardVersion", lang)}
          value="V3"
        />
        <InfoRow
          icon={<Database size={16} />}
          label={t("dataSource", lang)}
          value="Supabase"
        />
        <InfoRow
          icon={<ShieldCheck size={16} />}
          label={t("productRlsLabel", lang)}
          value={t("productRlsValue", lang)}
        />
        <InfoRow
          icon={<ClipboardList size={16} />}
          label={t("quoteRlsLabel", lang)}
          value={t("quoteRlsValue", lang)}
        />
      </AdminCard>
      <CompanySettingsPanel lang={lang} />
      <EmployeesPanel lang={lang} />
    </div>
  );
}

function CompanySettingsPanel({lang}: {lang:Lang}) {
  const {profile,loading,error} = useCompanySettings();
  const [form,setForm] = useState(emptyCompany);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(()=>{if(profile) setForm(profile);},[profile]);
  const fields = [
    ["legal_name_en","Legal name (English)","الاسم القانوني بالإنجليزية"],
    ["legal_name_ar","Legal name (Arabic)","الاسم القانوني بالعربية"],
    ["commercial_registration","Commercial registration","السجل التجاري"],
    ["address","Address","العنوان"],["email","Email","البريد الإلكتروني"],["phone","Phone","الهاتف"],
    ["bank_name","Bank","البنك"],["iban","IBAN","رقم الآيبان"]
  ] as const;
  async function save() {
    if (!form.legal_name_en.trim() || !form.legal_name_ar.trim()) {setMessage(lang==="ar"?"أدخل الاسم القانوني باللغتين":"Enter both legal names");return;}
    setSaving(true);setMessage("");
    const {error} = await supabase.from("company_settings").upsert({...form,id:true,updated_at:new Date().toISOString()});
    setSaving(false);setMessage(error?.message || (lang==="ar"?"تم الحفظ":"Saved"));
  }
  return <AdminCard style={{maxWidth:640,marginTop:16}}>
    <h2 className="text-sm font-semibold mb-4" style={{color:C.text}}>{lang==="ar"?"بيانات الشركة المالكة":"Company settings"}</h2>
    {loading ? <p>...</p> : error ? <p role="alert">{error}</p> : <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map(([key,en,ar])=><label key={key} className="text-xs" style={{color:C.muted}}>{lang==="ar"?ar:en}<input style={inputStyle()} value={form[key]} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))} /></label>)}
      </div>
      <button disabled={saving} onClick={save} className="mt-4 px-4 py-2 rounded text-xs font-semibold" style={{background:C.action,color:"#fff"}}>{lang==="ar"?"حفظ البيانات":"Save settings"}</button>
      {message && <p role="status" className="mt-2 text-xs">{message}</p>}
    </>}
  </AdminCard>;
}
