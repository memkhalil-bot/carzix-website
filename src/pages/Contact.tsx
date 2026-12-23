import { useState } from "react";
import { motion } from "framer-motion";
import { Phone, Mail, MapPin, CheckCircle, Loader2, Instagram } from "lucide-react";
import { websiteSupabase as supabase } from "@/lib/supabase";
import { trackEvent, type AnalyticsEvent } from "@/lib/analytics";
import { trackEvent as trackInternalEvent } from "@/lib/internalAnalytics";
import { fadeUp, stagger } from "@/lib/motion";
import { useLang } from "@/contexts/LanguageContext";
import WhyProfessionals from "@/components/WhyProfessionals";
import { validateName, validateEmail, validatePhone, validateMessage } from "@/lib/validation";
import Seo from "@/components/Seo";

interface Form {
  full_name: string;
  email: string;
  phone: string;
  message: string;
}

interface FormErrors {
  full_name?: string;
  email?: string;
  phone?: string;
  message?: string;
}

const emptyForm: Form = { full_name: "", email: "", phone: "", message: "" };

export default function Contact() {
  const { t, isAr } = useLang();
  const [form, setForm] = useState<Form>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});

  const contactInfo: {
    icon: typeof Phone;
    labelEn: string;
    labelAr: string;
    value: string;
    href?: string;
    event?: AnalyticsEvent;
    contactType?: "phone" | "email";
  }[] = [
    { icon: Phone, labelEn: "Phone", labelAr: "الهاتف", value: "+974 72252572", href: "tel:+97472252572", event: "click_contact_phone", contactType: "phone" },
    { icon: Mail, labelEn: "Email", labelAr: "البريد الإلكتروني", value: "hello@carzix.qa", href: "mailto:hello@carzix.qa", event: "click_contact_email", contactType: "email" },
    { icon: MapPin, labelEn: "Location", labelAr: "الموقع", value: t("Doha – Qatar", "الدوحة، دولة قطر"), href: undefined },
  ];

  function set(key: keyof Form) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const errs: FormErrors = {};
    const nameErr = validateName(form.full_name);
    if (nameErr) errs.full_name = isAr ? nameErr.ar : nameErr.en;
    const emailErr = validateEmail(form.email);
    if (emailErr) errs.email = isAr ? emailErr.ar : emailErr.en;
    const phoneErr = validatePhone(form.phone);
    if (phoneErr) errs.phone = isAr ? phoneErr.ar : phoneErr.en;
    const msgErr = validateMessage(form.message);
    if (msgErr) errs.message = isAr ? msgErr.ar : msgErr.en;

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setErrors({});
    setSubmitting(true);
    setError("");

    const { error: err } = await supabase.from("contact_messages").insert({
      name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      message: form.message.trim(),
    });

    setSubmitting(false);
    if (err) {
      console.error("[ContactForm] Supabase insert error:", err);
      setError(t(
        "Something went wrong. Please try again or contact us directly.",
        "حدث خطأ ما. يرجى المحاولة مرة أخرى أو التواصل معنا مباشرةً."
      ));
    } else {
      setSubmitted(true);
      setForm(emptyForm);
    }
  }

  const inputCls =
    "w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-[#0D4261] transition-colors";

  return (
    <>
      <Seo
        title={t("Contact Us", "اتصل بنا")}
        description={t(
          "Get in touch with CARZIX for wholesale quotes, bulk orders, and product inquiries. Our team in Doha, Qatar responds within 24 hours.",
          "تواصل مع CARZIX للحصول على عروض أسعار بالجملة والطلبات الكبيرة واستفسارات المنتجات. يرد فريقنا في الدوحة، دولة قطر خلال 24 ساعة."
        )}
      />
      {/* Hero */}
      <section className="relative pt-36 pb-20 bg-black overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_-10%,_rgba(13,66,97,0.25)_0%,_transparent_60%)]" />
        <motion.div
          initial="hidden"
          animate="show"
          variants={stagger}
          className="relative max-w-7xl mx-auto px-6 lg:px-8 text-center"
        >
          <motion.p variants={fadeUp} className="text-[#A29475] text-xs font-semibold tracking-widest uppercase mb-4">
            {t("Get in Touch", "تواصل معنا")}
          </motion.p>
          <motion.h1 variants={fadeUp} className="text-5xl sm:text-6xl font-black text-white mb-5">
            {t("Contact Us", "اتصل بنا")}
          </motion.h1>
          <motion.p variants={fadeUp} className="text-white/50 max-w-xl mx-auto text-lg">
            {t(
              "Have a question, need a quote, or want to discuss a bulk order? Our team is ready to help.",
              "هل لديك سؤال أو تحتاج عرض سعر أو تريد مناقشة طلب بالجملة؟ فريقنا جاهز للمساعدة."
            )}
          </motion.p>
        </motion.div>
      </section>

      {/* Why Professionals */}
      <WhyProfessionals />

      {/* Content */}
      <section className="py-16 bg-black">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid lg:grid-cols-5 gap-12">
            {/* Left: info panel */}
            <motion.div
              initial="hidden"
              whileInView="show"
              viewport={{ once: true }}
              variants={stagger}
              className="lg:col-span-2 flex flex-col gap-4"
            >
              <motion.h2 variants={fadeUp} className="text-2xl font-black text-white mb-2">
                {t("Let's Talk", "لنتحدث")}
              </motion.h2>
              <motion.p variants={fadeUp} className="text-[#9CA3AF] text-sm leading-relaxed mb-4">
                {t(
                  "Whether you need product information, a bulk quote, or a custom order for your studio or business — our team responds within 24 hours.",
                  "سواء كنت بحاجة إلى معلومات عن المنتج أو عرض سعر بالجملة أو طلب مخصص لمحلك أو شركتك — فريقنا يرد خلال 24 ساعة."
                )}
              </motion.p>

              {contactInfo.map(({ icon: Icon, labelEn, labelAr, value, href, event, contactType }) => (
                <motion.div
                  key={labelEn}
                  variants={fadeUp}
                  className="glass flex items-start gap-4 p-4 rounded-xl"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#0D4261]/14 border border-[#0D4261]/30 flex items-center justify-center shrink-0">
                    <Icon size={15} className="text-[#A29475]" />
                  </div>
                  <div>
                    <p className="text-white/35 text-xs mb-0.5">{isAr ? labelAr : labelEn}</p>
                    {href ? (
                      <a
                        href={href}
                        dir="ltr"
                        style={{ unicodeBidi: "isolate" }}
                        onClick={() => {
                          if (event) trackEvent(event, { source_page: "/contact" });
                          if (contactType) trackInternalEvent("contact_click", { source: "/contact", metadata: { type: contactType } });
                        }}
                        className="text-white text-sm font-medium hover:text-[#A29475] transition-colors"
                      >
                        {value}
                      </a>
                    ) : (
                      <p className="text-white text-sm font-medium">{value}</p>
                    )}
                  </div>
                </motion.div>
              ))}

              {/* Instagram */}
              <motion.div variants={fadeUp} className="glass flex items-start gap-4 p-4 rounded-xl">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#833ab4]/25 via-[#fd1d1d]/20 to-[#fcb045]/25 border border-white/10 flex items-center justify-center shrink-0">
                  <Instagram size={15} className="text-white/80" />
                </div>
                <div>
                  <p className="text-white/35 text-xs mb-0.5">Instagram</p>
                  <a
                    href="https://www.instagram.com/carzix.qa/"
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    style={{ unicodeBidi: "isolate" }}
                    className="text-white text-sm font-medium hover:text-[#A29475] transition-colors"
                  >
                    @carzix.qa
                  </a>
                </div>
              </motion.div>

            </motion.div>

            {/* Right: form */}
            <motion.div
              initial="hidden"
              whileInView="show"
              viewport={{ once: true }}
              variants={fadeUp}
              className="lg:col-span-3"
            >
              <div className="glass-dark p-8 rounded-2xl">
                {submitted ? (
                  <div className="flex flex-col items-center py-12 text-center">
                    <CheckCircle size={44} className="text-[#129B82] mb-4" />
                    <h3 className="text-white font-bold text-2xl mb-2">
                      {t("Message Sent!", "تم إرسال الرسالة!")}
                    </h3>
                    <p className="text-white/50 max-w-sm">
                      {t(
                        "Thank you for reaching out. Our team will respond within 24 hours.",
                        "شكراً لتواصلك. سيرد فريقنا خلال 24 ساعة."
                      )}
                    </p>
                    <button
                      onClick={() => setSubmitted(false)}
                      className="mt-8 px-6 py-2.5 border border-white/20 text-white text-sm rounded hover:border-white/40 transition-colors"
                    >
                      {t("Send Another Message", "إرسال رسالة أخرى")}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="grid sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-white/55 text-xs font-medium mb-1.5">
                          {t("Full Name *", "الاسم الكامل *")}
                        </label>
                        <input
                          type="text"
                          required
                          value={form.full_name}
                          onChange={set("full_name")}
                          placeholder={t("Your name", "اسمك")}
                          className={inputCls}
                        />
                        {errors.full_name && <p className="text-red-400 text-xs mt-1">{errors.full_name}</p>}
                      </div>
                      <div>
                        <label className="block text-white/55 text-xs font-medium mb-1.5">
                          {t("Email *", "البريد الإلكتروني *")}
                        </label>
                        <input
                          type="email"
                          required
                          value={form.email}
                          onChange={set("email")}
                          placeholder="hello@example.com"
                          className={inputCls}
                        />
                        {errors.email && <p className="text-red-400 text-xs mt-1">{errors.email}</p>}
                      </div>
                    </div>

                    <div>
                      <label className="block text-white/55 text-xs font-medium mb-1.5">
                        {t("Phone", "رقم الهاتف")}
                      </label>
                      <input
                        type="tel"
                        value={form.phone}
                        onChange={set("phone")}
                        placeholder="+974 XXXX XXXX"
                        className={inputCls}
                      />
                      {errors.phone && <p className="text-red-400 text-xs mt-1">{errors.phone}</p>}
                    </div>

                    <div>
                      <label className="block text-white/55 text-xs font-medium mb-1.5">
                        {t("Message *", "الرسالة *")}
                      </label>
                      <textarea
                        required
                        rows={6}
                        value={form.message}
                        onChange={set("message")}
                        placeholder={t(
                          "Tell us about your inquiry, products needed, or project…",
                          "أخبرنا عن استفسارك أو المنتجات المطلوبة أو مشروعك…"
                        )}
                        className={inputCls + " resize-none"}
                      />
                      {errors.message && <p className="text-red-400 text-xs mt-1">{errors.message}</p>}
                    </div>

                    {error && <p className="text-red-400 text-sm">{error}</p>}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-4 bg-[#0D4261] hover:bg-[#0a3350] disabled:opacity-60 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      {submitting ? (
                        <><Loader2 size={16} className="animate-spin" /> {t("Sending…", "جارٍ الإرسال…")}</>
                      ) : (
                        t("Send Message", "إرسال الرسالة")
                      )}
                    </button>
                  </form>
                )}
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Quick-action strip */}
      <section className="py-12 bg-zinc-950 border-t border-white/8">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-center gap-6 text-center sm:text-left">
          <p className="text-white/45 text-sm">{t("Prefer to call or WhatsApp?", "تفضل الاتصال أو واتساب؟")}</p>
          <a
            href="tel:+97472252572"
            onClick={() => {
              trackEvent("click_contact_phone", { source_page: "/contact" });
              trackInternalEvent("contact_click", { source: "/contact", metadata: { type: "phone" } });
            }}
            className="btn-brand inline-flex items-center gap-2 px-6 py-3 text-white font-semibold text-sm rounded"
          >
            <Phone size={14} /> <span dir="ltr" style={{ unicodeBidi: "isolate" }}>+974 72252572</span>
          </a>
          <a
            href="mailto:hello@carzix.qa"
            onClick={() => {
              trackEvent("click_contact_email", { source_page: "/contact" });
              trackInternalEvent("contact_click", { source: "/contact", metadata: { type: "email" } });
            }}
            className="inline-flex items-center gap-2 px-6 py-3 border border-white/18 hover:border-white/35 text-white/65 hover:text-white text-sm font-medium rounded transition-colors"
          >
            <Mail size={14} /> <span dir="ltr" style={{ unicodeBidi: "isolate" }}>hello@carzix.qa</span>
          </a>
        </div>
      </section>
    </>
  );
}
