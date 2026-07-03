import { useEffect, useState, useCallback, useRef } from "react";
import {
  Plus, Pencil, Trash2, Download, Search, X,
  CheckCircle, AlertCircle, Loader2, Tag,
  TrendingUp, TrendingDown, Minus,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { PriceListItem } from "@/lib/types";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { inputStyle, LabelEl } from "@/components/admin/formControls";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function calcMargin(cost: number, selling: number) {
  const amount = selling - cost;
  const pct = selling > 0 ? (amount / selling) * 100 : 0;
  return { amount, pct };
}

function fmtQAR(v: number) {
  return v.toLocaleString("en-QA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct(v: number) {
  return v.toFixed(1) + "%";
}

function marginColor(pct: number): string {
  if (pct >= 30) return C.success;
  if (pct >= 15) return C.action;
  if (pct > 0)   return "#F59E0B";
  return C.danger;
}

function MarginIcon({ pct }: { pct: number }) {
  if (pct >= 30) return <TrendingUp size={11} />;
  if (pct > 0)   return <Minus size={11} />;
  return <TrendingDown size={11} />;
}

function exportToCsv(items: PriceListItem[]) {
  const headers = [
    "Product Name", "Product Name (AR)", "Category", "Size/Unit",
    "Cost (QAR)", "Selling (QAR)", "B2B (QAR)", "Min (QAR)",
    "Margin (QAR)", "Margin %", "Active", "Notes",
  ];
  const rows = items.map((i) => [
    `"${i.product_name}"`,
    `"${i.product_name_ar ?? ""}"`,
    `"${i.category ?? ""}"`,
    `"${i.size_or_unit ?? ""}"`,
    i.cost_price.toFixed(2),
    i.selling_price.toFixed(2),
    i.b2b_price.toFixed(2),
    i.minimum_price.toFixed(2),
    i.margin_amount.toFixed(2),
    i.margin_percent.toFixed(1),
    i.is_active ? "Yes" : "No",
    `"${(i.notes ?? "").replace(/"/g, '""')}"`,
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `carzix-price-list-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Modal Form ───────────────────────────────────────────────────────────────

interface FormData {
  product_name: string;
  product_name_ar: string;
  category: string;
  size_or_unit: string;
  cost_price: string;
  selling_price: string;
  minimum_price: string;
  b2b_price: string;
  is_active: boolean;
  notes: string;
}

const EMPTY_FORM: FormData = {
  product_name: "",
  product_name_ar: "",
  category: "",
  size_or_unit: "",
  cost_price: "0",
  selling_price: "0",
  minimum_price: "0",
  b2b_price: "0",
  is_active: true,
  notes: "",
};

function itemToForm(item: PriceListItem): FormData {
  return {
    product_name:    item.product_name,
    product_name_ar: item.product_name_ar ?? "",
    category:        item.category ?? "",
    size_or_unit:    item.size_or_unit ?? "",
    cost_price:      String(item.cost_price),
    selling_price:   String(item.selling_price),
    minimum_price:   String(item.minimum_price),
    b2b_price:       String(item.b2b_price),
    is_active:       item.is_active,
    notes:           item.notes ?? "",
  };
}

interface ItemModalProps {
  lang: Lang;
  mode: "new" | "edit";
  initial: FormData;
  saving: boolean;
  onSave: (data: FormData) => void;
  onClose: () => void;
}

function ItemModal({ lang, mode, initial, saving, onSave, onClose }: ItemModalProps) {
  const [form, setForm] = useState<FormData>(initial);
  const inp = inputStyle();
  const isRTL = lang === "ar";

  const cost    = parseFloat(form.cost_price)    || 0;
  const selling = parseFloat(form.selling_price) || 0;
  const { amount: mAmt, pct: mPct } = calcMargin(cost, selling);

  function set<K extends keyof FormData>(key: K, val: FormData[K]) {
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(2px)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-2xl rounded-lg overflow-hidden"
        style={{ background: C.surface, border: `1px solid ${C.border}`, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(30,38,51,0.12)" }}
        dir={isRTL ? "rtl" : "ltr"}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: `1px solid ${C.border}`, background: C.surface2 }}>
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: C.actionDim, color: C.action }}>
              <Tag size={14} />
            </span>
            <h3 className="text-base font-bold" style={{ color: C.muted }}>
              {mode === "new" ? t("plNewItem", lang) : t("plEditItem", lang)}
            </h3>
          </div>
          <button onClick={onClose} style={{ color: C.muted }} className="hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Names */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("plProductNameEn", lang)} <span style={{ color: C.danger }}>*</span></LabelEl>
              <input style={inp} value={form.product_name} onChange={(e) => set("product_name", e.target.value)} placeholder="CARZIX Pro Cleaner" />
            </div>
            <div>
              <LabelEl>{t("plProductNameAr", lang)}</LabelEl>
              <input style={{ ...inp, direction: "rtl" }} value={form.product_name_ar} onChange={(e) => set("product_name_ar", e.target.value)} placeholder="منظف برو كارزيكس" />
            </div>
          </div>

          {/* Category + Size */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("plCategory", lang)}</LabelEl>
              <input style={inp} value={form.category} onChange={(e) => set("category", e.target.value)} placeholder="Car Care" />
            </div>
            <div>
              <LabelEl>{t("plSizeUnit", lang)}</LabelEl>
              <input style={inp} value={form.size_or_unit} onChange={(e) => set("size_or_unit", e.target.value)} placeholder="5L" />
            </div>
          </div>

          {/* Prices */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("plCostPrice", lang)}</LabelEl>
              <input style={inp} type="number" min={0} step="any" value={form.cost_price}
                onChange={(e) => set("cost_price", e.target.value)} />
            </div>
            <div>
              <LabelEl>{t("plSellingPrice", lang)}</LabelEl>
              <input style={inp} type="number" min={0} step="any" value={form.selling_price}
                onChange={(e) => set("selling_price", e.target.value)} />
            </div>
            <div>
              <LabelEl>{t("plMinPrice", lang)}</LabelEl>
              <input style={inp} type="number" min={0} step="any" value={form.minimum_price}
                onChange={(e) => set("minimum_price", e.target.value)} />
            </div>
            <div>
              <LabelEl>{t("plB2bPrice", lang)}</LabelEl>
              <input style={inp} type="number" min={0} step="any" value={form.b2b_price}
                onChange={(e) => set("b2b_price", e.target.value)} />
            </div>
          </div>

          {/* Live margin display */}
          <div
            className="flex items-center gap-4 px-4 py-3 rounded-lg text-sm"
            style={{ background: C.surface2, border: `1px solid ${C.border}` }}
          >
            <span style={{ color: C.muted }}>{t("plMarginAmount", lang)}</span>
            <span className="font-bold tabular-nums" style={{ color: marginColor(mPct) }}>
              QAR {fmtQAR(mAmt)}
            </span>
            <span style={{ color: C.mutedDim }}>·</span>
            <span style={{ color: C.muted }}>{t("plMarginPct", lang)}</span>
            <span className="flex items-center gap-1 font-bold" style={{ color: marginColor(mPct) }}>
              <MarginIcon pct={mPct} />
              {fmtPct(mPct)}
            </span>
          </div>

          {/* Notes */}
          <div>
            <LabelEl>{t("plNotes", lang)}</LabelEl>
            <textarea
              style={{ ...inp, minHeight: 64, resize: "vertical" }}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder={lang === "ar" ? "ملاحظات اختيارية…" : "Optional notes…"}
            />
          </div>

          {/* Active toggle */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              className="relative w-10 h-5 rounded-full transition-colors"
              style={{ background: form.is_active ? C.success + "cc" : C.surface2, border: `1px solid ${form.is_active ? C.success : C.border}` }}
              onClick={() => set("is_active", !form.is_active)}
            >
              <span
                className="absolute top-0.5 w-4 h-4 rounded-full transition-all"
                style={{
                  background: form.is_active ? C.success : C.mutedDim,
                  left: form.is_active ? "calc(100% - 18px)" : "2px",
                }}
              />
            </div>
            <span className="text-sm" style={{ color: form.is_active ? C.text : C.muted }}>
              {form.is_active ? t("plIsActive", lang) : t("plFilterInactive", lang)}
            </span>
          </label>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end gap-3 px-6 py-4"
          style={{ borderTop: `1px solid ${C.border}` }}
        >
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
          >
            {t("cancel", lang)}
          </button>
          <button
            onClick={() => onSave(form)}
            disabled={saving || !form.product_name.trim()}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
            style={{ background: C.action, color: "#ffffff" }}
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
            {t("plSaveItem", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Tab ─────────────────────────────────────────────────────────────────

export function PriceListTab({ lang }: { lang: Lang }) {
  const [items, setItems]               = useState<PriceListItem[]>([]);
  const [loading, setLoading]           = useState(true);
  const [search, setSearch]             = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [modalMode, setModalMode]       = useState<"new" | "edit" | null>(null);
  const [editItem, setEditItem]         = useState<PriceListItem | null>(null);
  const [saving, setSaving]             = useState(false);
  const [confirmId, setConfirmId]       = useState<string | null>(null);
  const [feedback, setFeedback]         = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRTL = lang === "ar";

  function showFeedback(type: "success" | "error", msg: string) {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ type, msg });
    feedbackTimer.current = setTimeout(() => setFeedback(null), 4000);
  }

  const fetchItems = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("price_list")
      .select("*")
      .order("category", { ascending: true })
      .order("product_name", { ascending: true });
    setItems(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  // Derived
  const categories = Array.from(new Set(items.map((i) => i.category).filter(Boolean))) as string[];

  const filtered = items.filter((item) => {
    if (statusFilter === "active"   && !item.is_active) return false;
    if (statusFilter === "inactive" && item.is_active)  return false;
    if (categoryFilter && item.category !== categoryFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        item.product_name.toLowerCase().includes(q) ||
        (item.product_name_ar ?? "").includes(q) ||
        (item.category ?? "").toLowerCase().includes(q) ||
        (item.size_or_unit ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Save
  async function handleSave(form: FormData) {
    if (!form.product_name.trim()) return;
    setSaving(true);
    const cost    = parseFloat(form.cost_price)    || 0;
    const selling = parseFloat(form.selling_price) || 0;
    const { amount, pct } = calcMargin(cost, selling);
    const basePayload = {
      product_name:    form.product_name.trim(),
      product_name_ar: form.product_name_ar.trim() || null,
      category:        form.category.trim()    || null,
      size_or_unit:    form.size_or_unit.trim() || null,
      cost_price:      cost,
      selling_price:   selling,
      minimum_price:   parseFloat(form.minimum_price) || 0,
      b2b_price:       parseFloat(form.b2b_price)     || 0,
      margin_amount:   amount,
      margin_percent:  pct,
      is_active:       form.is_active,
      notes:           form.notes.trim() || null,
    };

    let err;
    if (modalMode === "edit" && editItem) {
      ({ error: err } = await supabase.from("price_list").update({ ...basePayload, updated_at: new Date().toISOString() }).eq("id", editItem.id));
    } else {
      ({ error: err } = await supabase.from("price_list").insert(basePayload));
    }

    setSaving(false);
    if (err) {
      showFeedback("error", t("plSaveError", lang));
    } else {
      showFeedback("success", t("plSaved", lang));
      setModalMode(null);
      setEditItem(null);
      fetchItems();
    }
  }

  // Delete
  async function handleDelete(id: string) {
    const { error } = await supabase.from("price_list").delete().eq("id", id);
    setConfirmId(null);
    if (error) {
      showFeedback("error", t("plDeleteError", lang));
    } else {
      showFeedback("success", t("plDeleted", lang));
      setItems((prev) => prev.filter((i) => i.id !== id));
    }
  }

  const inp = inputStyle();
  // InApp inventory table header — regular weight, no uppercase
  const thStyle: React.CSSProperties = {
    padding: "11px 12px",
    textAlign: "left",
    fontSize: 13,
    fontWeight: 500,
    color: C.muted,
    whiteSpace: "nowrap",
    borderBottom: `1px solid ${C.border}`,
    background: C.surface2,
  };
  const tdStyle: React.CSSProperties = {
    padding: "11px 12px",
    fontSize: 13,
    borderBottom: `1px solid ${C.borderLight}`,
    verticalAlign: "middle",
  };

  return (
    <div className="space-y-4" dir={isRTL ? "rtl" : "ltr"}>
      {/* Modal */}
      {modalMode && (
        <ItemModal
          lang={lang}
          mode={modalMode}
          initial={modalMode === "edit" && editItem ? itemToForm(editItem) : EMPTY_FORM}
          saving={saving}
          onSave={handleSave}
          onClose={() => { setModalMode(null); setEditItem(null); }}
        />
      )}

      {/* Header — InApp inventory style */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 500, color: C.text, margin: 0, lineHeight: 1.25 }}>
            {t("plTitle", lang)}
          </h1>
          <p style={{ fontSize: 13, color: C.muted, margin: "4px 0 0" }}>
            {isRTL ? "إدارة كتالوج الأسعار والمنتجات" : "Manage your product price list"}
          </p>
        </div>
        <button
          onClick={() => setModalMode("new")}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold shrink-0"
          style={{ background: C.action, color: "#ffffff" }}
        >
          <Plus size={14} /> {t("plAddItem", lang)}
        </button>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm"
          style={
            feedback.type === "success"
              ? { background: "rgba(47,179,68,0.06)", color: C.success, border: "1px solid rgba(47,179,68,0.20)" }
              : { background: "rgba(214,57,57,0.06)", color: C.danger,  border: "1px solid rgba(214,57,57,0.20)" }
          }
        >
          {feedback.type === "success" ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
          {feedback.msg}
        </div>
      )}

      {/* Metrics — InApp Reports stat-card style */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          {
            label: t("plTotalItems", lang),
            value: items.length,
            sub:   isRTL ? `موزعة على ${categories.length} فئة` : `across ${categories.length} categories`,
            color: C.text,
          },
          {
            label: t("plActiveItems", lang),
            value: items.filter((i) => i.is_active).length,
            sub:   isRTL ? "منتجات مرئية على الموقع" : "visible on the website",
            color: C.success,
          },
          {
            label: t("plCategories", lang),
            value: categories.length,
            sub:   isRTL ? "تصنيف فريد" : "unique categories",
            color: C.action,
          },
        ].map((m) => (
          <div
            key={m.label}
            style={{
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              padding: "20px",
              boxShadow: C.shadow,
            }}
          >
            <p style={{ fontSize: 13, fontWeight: 500, color: C.muted, marginBottom: 14 }}>{m.label}</p>
            <p style={{ fontSize: 28, fontWeight: 700, color: m.color, lineHeight: 1, marginBottom: 6, fontVariantNumeric: "tabular-nums" }}>{m.value}</p>
            <p style={{ fontSize: 12, color: C.mutedDim, margin: 0 }}>{m.sub}</p>
          </div>
        ))}
      </div>

      {/* Search + filters — InApp inventory toolbar style */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Search — left, fixed max-width like InApp */}
        <div className="relative" style={{ maxWidth: 260, flex: "0 0 auto", width: "100%" }}>
          <Search size={13} className="absolute top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: C.mutedDim, [isRTL ? "right" : "left"]: 10 }} />
          <input
            style={{ ...inp, paddingLeft: isRTL ? 10 : 30, paddingRight: isRTL ? 30 : 10, width: "100%" }}
            placeholder={t("plSearchPlaceholder", lang)}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute top-1/2 -translate-y-1/2"
              style={{ color: C.mutedDim, [isRTL ? "left" : "right"]: 8 }}>
              <X size={13} />
            </button>
          )}
        </div>

        {/* Right cluster: status | category | export */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status filter */}
          <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
            {(["all", "active", "inactive"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className="px-3 py-1.5 text-xs font-medium transition-colors"
                style={{
                  background: statusFilter === s ? C.actionDim : "transparent",
                  color: statusFilter === s ? C.action : C.muted,
                  borderRight: s !== "inactive" ? `1px solid ${C.border}` : "none",
                }}
              >
                {s === "all" ? t("plFilterAll", lang) : s === "active" ? t("plFilterActive", lang) : t("plFilterInactive", lang)}
              </button>
            ))}
          </div>

          {/* Category filter */}
          {categories.length > 0 && (
            <select
              style={{ ...inp, maxWidth: 160 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">{t("plAllCategories", lang)}</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}

          {/* Export — InApp outlined secondary button */}
          <button
            onClick={() => exportToCsv(filtered)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{ background: "transparent", color: C.muted, border: `1px solid ${C.border}` }}
          >
            <Download size={13} /> {t("plExportCsv", lang)}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={24} className="animate-spin" style={{ color: C.action }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm" style={{ color: C.mutedDim }}>
            {items.length === 0 ? t("plNoItems", lang) : t("plNoResults", lang)}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: 36, textAlign: "center" }}>#</th>
                  <th style={thStyle}>{t("plProductNameEn", lang)}</th>
                  <th style={thStyle}>{t("plProductNameAr", lang)}</th>
                  <th style={thStyle}>{t("plCategory", lang)}</th>
                  <th style={thStyle}>{t("plSizeUnit", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("plCostPrice", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("plSellingPrice", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("plB2bPrice", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("plMarginPct", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "center" }}>{t("plIsActive", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "center", width: 80 }}>{t("actions", lang)}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item, idx) => (
                  <tr
                    key={item.id}
                    style={{ background: C.surface }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = C.surface2; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = C.surface; }}
                  >
                    <td style={{ ...tdStyle, textAlign: "center", color: C.mutedDim }}>{idx + 1}</td>

                    <td style={{ ...tdStyle, fontWeight: 600, color: C.text, maxWidth: 200 }}>
                      <div className="truncate">{item.product_name}</div>
                      {item.notes && (
                        <div className="truncate text-[10px] mt-0.5" style={{ color: C.mutedDim }}>
                          {item.notes}
                        </div>
                      )}
                    </td>

                    <td style={{ ...tdStyle, color: C.muted, direction: "rtl", textAlign: "right" }}>
                      {item.product_name_ar ?? "—"}
                    </td>

                    <td style={{ ...tdStyle, color: C.muted }}>
                      {item.category
                        ? <span className="px-2 py-0.5 rounded text-[10px] font-medium"
                            style={{ background: C.actionDim, color: C.action }}>{item.category}</span>
                        : <span style={{ color: C.mutedDim }}>—</span>}
                    </td>

                    <td style={{ ...tdStyle, color: C.muted }}>
                      {item.size_or_unit ?? "—"}
                    </td>

                    {/* Cost — slightly dimmer to indicate internal */}
                    <td style={{ ...tdStyle, textAlign: "right", color: C.mutedDim, fontVariantNumeric: "tabular-nums" }}>
                      {fmtQAR(item.cost_price)}
                    </td>

                    <td style={{ ...tdStyle, textAlign: "right", color: C.text, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                      {fmtQAR(item.selling_price)}
                    </td>

                    <td style={{ ...tdStyle, textAlign: "right", color: C.action, fontVariantNumeric: "tabular-nums" }}>
                      {fmtQAR(item.b2b_price)}
                    </td>

                    <td style={{ ...tdStyle, textAlign: "right" }}>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[11px]"
                        style={{ color: marginColor(item.margin_percent), background: marginColor(item.margin_percent) + "18" }}
                      >
                        <MarginIcon pct={item.margin_percent} />
                        {fmtPct(item.margin_percent)}
                      </span>
                    </td>

                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      <span
                        className="inline-block w-2 h-2 rounded-full"
                        style={{ background: item.is_active ? C.success : C.mutedDim }}
                        title={item.is_active ? t("plFilterActive", lang) : t("plFilterInactive", lang)}
                      />
                    </td>

                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      {confirmId === item.id ? (
                        <div className="flex items-center gap-1 justify-center">
                          <button
                            onClick={() => handleDelete(item.id)}
                            className="px-2 py-0.5 rounded text-[10px] font-semibold"
                            style={{ background: C.danger + "22", color: C.danger, border: `1px solid ${C.danger}44` }}
                          >
                            {lang === "ar" ? "تأكيد" : "Confirm"}
                          </button>
                          <button onClick={() => setConfirmId(null)} style={{ color: C.mutedDim }}>
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 justify-center">
                          <button
                            onClick={() => { setEditItem(item); setModalMode("edit"); }}
                            title={t("edit", lang)}
                            className="p-1.5 rounded transition-colors"
                            style={{ color: C.muted, border: `1px solid transparent` }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = C.action; e.currentTarget.style.borderColor = C.action + "44"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = C.muted;  e.currentTarget.style.borderColor = "transparent"; }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            onClick={() => setConfirmId(item.id)}
                            title={t("plDeleteItem", lang)}
                            className="p-1.5 rounded transition-colors"
                            style={{ color: C.muted, border: `1px solid transparent` }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = C.danger; e.currentTarget.style.borderColor = C.danger + "44"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = C.muted;  e.currentTarget.style.borderColor = "transparent"; }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <p className="text-xs text-right" style={{ color: C.mutedDim }}>
          {filtered.length} {lang === "ar" ? "بند" : "items"}
          {items.length !== filtered.length && ` / ${items.length} ${lang === "ar" ? "إجمالي" : "total"}`}
        </p>
      )}
    </div>
  );
}
