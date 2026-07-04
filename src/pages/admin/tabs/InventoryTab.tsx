import { useEffect, useState, useCallback, useRef } from "react";
import {
  Plus, Pencil, Trash2, Download, Upload, Search, X,
  CheckCircle, AlertCircle, Loader2, Boxes, FileDown, AlertTriangle,
} from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { inputStyle, LabelEl } from "@/components/admin/formControls";

// ─── Types ───────────────────────────────────────────────────────────────────

interface InventoryItem {
  id: string;
  created_at: string;
  updated_at: string;
  product_name: string;
  product_name_ar: string | null;
  sku: string | null;
  category: string | null;
  unit: string | null;
  quantity_in_stock: number;
  minimum_stock: number;
  cost_price: number | null;
  selling_price: number | null;
  is_active: boolean;
  notes: string | null;
}

interface ImportRow {
  idx: number;
  product_name: string;
  product_name_ar: string | null;
  sku: string | null;
  category: string | null;
  unit: string | null;
  quantity_in_stock: number;
  minimum_stock: number;
  cost_price: number | null;
  selling_price: number | null;
  notes: string | null;
  errors: string[];
  action: "insert" | "update" | "skip";
}

type StockStatus = "in_stock" | "low_stock" | "out_of_stock";
type StatusFilter = "all" | StockStatus;

function getStockStatus(item: InventoryItem): StockStatus {
  if (item.quantity_in_stock <= 0) return "out_of_stock";
  if (item.quantity_in_stock <= item.minimum_stock) return "low_stock";
  return "in_stock";
}

// ─── Stock Badge ─────────────────────────────────────────────────────────────

const STOCK_CONFIG: Record<StockStatus, { color: string; bg: string; ar: string; en: string }> = {
  in_stock:     { color: C.success, bg: C.success + "1a", ar: "متوفر",  en: "In Stock" },
  low_stock:    { color: C.warning, bg: C.warning + "1a", ar: "منخفض",  en: "Low Stock" },
  out_of_stock: { color: C.danger,  bg: C.danger  + "1a", ar: "نفد",     en: "Out of Stock" },
};

function StockBadge({ status, lang }: { status: StockStatus; lang: Lang }) {
  const cfg = STOCK_CONFIG[status];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap"
      style={{ color: cfg.color, background: cfg.bg }}
    >
      {cfg[lang]}
    </span>
  );
}

// ─── Form ─────────────────────────────────────────────────────────────────────

interface FormData {
  product_name: string;
  product_name_ar: string;
  sku: string;
  category: string;
  unit: string;
  quantity_in_stock: string;
  minimum_stock: string;
  cost_price: string;
  selling_price: string;
  is_active: boolean;
  notes: string;
}

const EMPTY_FORM: FormData = {
  product_name: "",
  product_name_ar: "",
  sku: "",
  category: "",
  unit: "",
  quantity_in_stock: "0",
  minimum_stock: "0",
  cost_price: "",
  selling_price: "",
  is_active: true,
  notes: "",
};

function itemToForm(item: InventoryItem): FormData {
  return {
    product_name:      item.product_name,
    product_name_ar:   item.product_name_ar ?? "",
    sku:               item.sku ?? "",
    category:          item.category ?? "",
    unit:              item.unit ?? "",
    quantity_in_stock: String(item.quantity_in_stock),
    minimum_stock:     String(item.minimum_stock),
    cost_price:        item.cost_price != null ? String(item.cost_price) : "",
    selling_price:     item.selling_price != null ? String(item.selling_price) : "",
    is_active:         item.is_active,
    notes:             item.notes ?? "",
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

  function set<K extends keyof FormData>(key: K, val: FormData[K]) {
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  const qty  = parseInt(form.quantity_in_stock) || 0;
  const min  = parseInt(form.minimum_stock)     || 0;
  const cost    = parseFloat(form.cost_price)    || 0;
  const selling = parseFloat(form.selling_price) || 0;
  const margin  = selling > 0 ? ((selling - cost) / selling * 100).toFixed(1) : null;

  const previewStatus: StockStatus = qty <= 0 ? "out_of_stock" : qty <= min ? "low_stock" : "in_stock";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(2px)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-2xl rounded-lg overflow-hidden"
        style={{
          background: C.surface,
          border: `1px solid ${C.border}`,
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 60px rgba(30,38,51,0.14)",
        }}
        dir={isRTL ? "rtl" : "ltr"}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: `1px solid ${C.border}`, background: C.surface2 }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: C.actionDim, color: C.action }}
            >
              <Boxes size={14} />
            </span>
            <h3 className="text-base font-bold" style={{ color: C.text }}>
              {mode === "new" ? t("invNewItem", lang) : t("invEditItem", lang)}
            </h3>
          </div>
          <button onClick={onClose} style={{ color: C.muted }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Names */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("invProductNameEn", lang)} <span style={{ color: C.danger }}>*</span></LabelEl>
              <input
                style={inp}
                value={form.product_name}
                onChange={(e) => set("product_name", e.target.value)}
                placeholder="CARZIX Pro Cleaner"
              />
            </div>
            <div>
              <LabelEl>{t("invProductNameAr", lang)}</LabelEl>
              <input
                style={{ ...inp, direction: "rtl" }}
                value={form.product_name_ar}
                onChange={(e) => set("product_name_ar", e.target.value)}
                placeholder="منظف برو"
              />
            </div>
          </div>

          {/* SKU + Category */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("invSku", lang)}</LabelEl>
              <input
                style={inp}
                value={form.sku}
                onChange={(e) => set("sku", e.target.value)}
                placeholder="CZ-001"
              />
            </div>
            <div>
              <LabelEl>{t("category", lang)}</LabelEl>
              <input
                style={inp}
                value={form.category}
                onChange={(e) => set("category", e.target.value)}
                placeholder="Car Care"
              />
            </div>
          </div>

          {/* Unit */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("invUnit", lang)}</LabelEl>
              <input
                style={inp}
                value={form.unit}
                onChange={(e) => set("unit", e.target.value)}
                placeholder={lang === "ar" ? "قطعة / لتر / كجم / صندوق" : "piece / liter / kg / box"}
              />
            </div>
            <div />
          </div>

          {/* Stock quantities */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("invQtyInStock", lang)}</LabelEl>
              <input
                style={inp}
                type="number"
                min={0}
                step={1}
                value={form.quantity_in_stock}
                onChange={(e) => set("quantity_in_stock", e.target.value)}
              />
            </div>
            <div>
              <LabelEl>{t("invMinStock", lang)}</LabelEl>
              <input
                style={inp}
                type="number"
                min={0}
                step={1}
                value={form.minimum_stock}
                onChange={(e) => set("minimum_stock", e.target.value)}
              />
            </div>
          </div>

          {/* Prices */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <LabelEl>{t("invCostPrice", lang)}</LabelEl>
              <input
                style={inp}
                type="number"
                min={0}
                step="any"
                value={form.cost_price}
                onChange={(e) => set("cost_price", e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div>
              <LabelEl>{t("invSellingPrice", lang)}</LabelEl>
              <input
                style={inp}
                type="number"
                min={0}
                step="any"
                value={form.selling_price}
                onChange={(e) => set("selling_price", e.target.value)}
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Live preview bar */}
          <div
            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 rounded-lg text-sm"
            style={{ background: C.surface2, border: `1px solid ${C.border}` }}
          >
            <div className="flex items-center gap-2">
              <span style={{ color: C.muted }}>{lang === "ar" ? "الحالة:" : "Status:"}</span>
              <StockBadge status={previewStatus} lang={lang} />
            </div>
            {margin !== null && (
              <div className="flex items-center gap-2">
                <span style={{ color: C.muted }}>{lang === "ar" ? "هامش الربح:" : "Margin:"}</span>
                <span className="font-semibold tabular-nums" style={{ color: parseFloat(margin) >= 20 ? C.success : parseFloat(margin) >= 0 ? C.warning : C.danger }}>
                  {margin}%
                </span>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <LabelEl>{t("notes", lang)}</LabelEl>
            <textarea
              style={{ ...inp, minHeight: 56, resize: "vertical" }}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder={lang === "ar" ? "ملاحظات اختيارية…" : "Optional notes…"}
            />
          </div>

          {/* Active toggle */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              className="relative w-10 h-5 rounded-full transition-colors"
              style={{
                background: form.is_active ? C.success + "cc" : C.surface2,
                border: `1px solid ${form.is_active ? C.success : C.border}`,
              }}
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
              {form.is_active ? t("invIsActive", lang) : t("invIsInactive", lang)}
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
            {t("invSaveItem", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Excel helpers ─────────────────────────────────────────────────────────────

// Template column headers — must match exactly what parseImportRow reads
const TEMPLATE_HEADERS = [
  "Product Name",
  "Product Name AR",
  "SKU",
  "Category",
  "Unit",
  "Qty in Stock",
  "Minimum Stock",
  "Cost Price",
  "Selling Price",
  "Notes",
];

function downloadTemplate() {
  const exampleRow = [
    "CARZIX Pro Cleaner",
    "منظف برو",
    "CZ-001",
    "Car Care",
    "Liter",
    10,
    5,
    25.00,
    45.00,
    "Optional notes",
  ];
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, exampleRow]);

  // Set column widths
  ws["!cols"] = TEMPLATE_HEADERS.map((h) =>
    h.includes("Name") ? { wch: 28 } : { wch: 16 }
  );

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Inventory Template");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buf], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "carzix-inventory-template.xlsx";
  a.click();
  URL.revokeObjectURL(url);
}

function exportToExcel(items: InventoryItem[]) {
  // Column names aligned with template so export → edit → re-import round-trips
  const rows = items.map((item) => ({
    "Product Name":   item.product_name,
    "Product Name AR": item.product_name_ar ?? "",
    "SKU":            item.sku ?? "",
    "Category":       item.category ?? "",
    "Unit":           item.unit ?? "",
    "Qty in Stock":   item.quantity_in_stock,
    "Minimum Stock":  item.minimum_stock,
    "Cost Price":     item.cost_price ?? "",
    "Selling Price":  item.selling_price ?? "",
    "Notes":          item.notes ?? "",
    // Extra read-only columns not in the template
    "Stock Status":   getStockStatus(item) === "in_stock" ? "In Stock" : getStockStatus(item) === "low_stock" ? "Low Stock" : "Out of Stock",
    "Active":         item.is_active ? "Yes" : "No",
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Inventory");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buf], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `carzix-inventory-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function parseImportRow(raw: Record<string, unknown>, idx: number, lang: Lang): Omit<ImportRow, "action"> {
  const errors: string[] = [];

  // Accept both new template names and old export column names
  const product_name =
    str(raw["Product Name"] ?? raw["Product Name (EN)"] ?? raw["product_name"]);
  const product_name_ar =
    str(raw["Product Name AR"] ?? raw["Product Name (AR)"] ?? raw["product_name_ar"]) || null;
  const sku =
    str(raw["SKU"] ?? raw["sku"]) || null;
  const category =
    str(raw["Category"] ?? raw["category"]) || null;
  const unit =
    str(raw["Unit"] ?? raw["unit"]) || null;

  const qtyRaw = raw["Qty in Stock"] ?? raw["quantity_in_stock"] ?? 0;
  const minRaw = raw["Minimum Stock"] ?? raw["Min Stock"] ?? raw["minimum_stock"] ?? 0;
  const costRaw = raw["Cost Price"] ?? raw["Cost Price (QAR)"] ?? raw["cost_price"];
  const sellRaw = raw["Selling Price"] ?? raw["Selling Price (QAR)"] ?? raw["selling_price"];

  const quantity_in_stock = Math.max(0, parseInt(String(qtyRaw)) || 0);
  const minimum_stock = Math.max(0, parseInt(String(minRaw)) || 0);

  const cost_price =
    costRaw != null && costRaw !== ""
      ? (() => { const n = Number(costRaw); return isNaN(n) ? null : n; })()
      : null;
  const selling_price =
    sellRaw != null && sellRaw !== ""
      ? (() => { const n = Number(sellRaw); return isNaN(n) ? null : n; })()
      : null;

  const notes = str(raw["Notes"] ?? raw["notes"]) || null;

  if (!product_name) {
    errors.push(lang === "ar" ? `صف ${idx + 1}: اسم المنتج مطلوب` : `Row ${idx + 1}: Product Name is required`);
  }
  if (costRaw != null && costRaw !== "" && cost_price === null) {
    errors.push(lang === "ar" ? `صف ${idx + 1}: سعر التكلفة غير صالح` : `Row ${idx + 1}: Invalid cost price`);
  }
  if (sellRaw != null && sellRaw !== "" && selling_price === null) {
    errors.push(lang === "ar" ? `صف ${idx + 1}: سعر البيع غير صالح` : `Row ${idx + 1}: Invalid selling price`);
  }

  return { idx, product_name, product_name_ar, sku, category, unit, quantity_in_stock, minimum_stock, cost_price, selling_price, notes, errors };
}

function makeImportPayload(r: ImportRow) {
  return {
    product_name:      r.product_name,
    product_name_ar:   r.product_name_ar,
    sku:               r.sku,
    category:          r.category,
    unit:              r.unit,
    quantity_in_stock: r.quantity_in_stock,
    minimum_stock:     r.minimum_stock,
    cost_price:        r.cost_price,
    selling_price:     r.selling_price,
    notes:             r.notes,
    is_active:         true,
  };
}

// ─── Import Preview Modal ──────────────────────────────────────────────────────

interface ImportPreviewModalProps {
  rows: ImportRow[];
  confirming: boolean;
  lang: Lang;
  onConfirm: () => void;
  onClose: () => void;
}

function ImportPreviewModal({ rows, confirming, lang, onConfirm, onClose }: ImportPreviewModalProps) {
  const isRTL = lang === "ar";
  const insertCount = rows.filter((r) => r.action === "insert" && r.errors.length === 0).length;
  const updateCount = rows.filter((r) => r.action === "update" && r.errors.length === 0).length;
  const skipCount   = rows.filter((r) => r.errors.length > 0).length;
  const validCount  = insertCount + updateCount;

  const thS: React.CSSProperties = {
    padding: "9px 12px",
    fontSize: 12,
    fontWeight: 500,
    color: C.muted,
    background: C.surface2,
    borderBottom: `1px solid ${C.border}`,
    whiteSpace: "nowrap",
    textAlign: "left",
  };
  const tdS: React.CSSProperties = {
    padding: "8px 12px",
    fontSize: 12,
    borderBottom: `1px solid ${C.borderLight}`,
    verticalAlign: "top",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(2px)" }}
      onClick={(e) => { if (e.target === e.currentTarget && !confirming) onClose(); }}
    >
      <div
        className="w-full max-w-4xl rounded-lg flex flex-col"
        style={{
          background: C.surface,
          border: `1px solid ${C.border}`,
          maxHeight: "90vh",
          boxShadow: "0 20px 60px rgba(30,38,51,0.16)",
        }}
        dir={isRTL ? "rtl" : "ltr"}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5 shrink-0"
          style={{ borderBottom: `1px solid ${C.border}`, background: C.surface2 }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: C.actionDim, color: C.action }}
            >
              <Upload size={14} />
            </span>
            <h3 className="text-base font-bold" style={{ color: C.text }}>
              {lang === "ar" ? "معاينة الاستيراد" : "Import Preview"}
            </h3>
          </div>
          {!confirming && (
            <button onClick={onClose} style={{ color: C.muted }}>
              <X size={18} />
            </button>
          )}
        </div>

        {/* Summary strip */}
        <div
          className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 shrink-0"
          style={{ borderBottom: `1px solid ${C.border}`, background: "#f9fafb" }}
        >
          <div className="flex items-center gap-2 text-sm">
            <span className="w-2 h-2 rounded-full" style={{ background: C.success }} />
            <span style={{ color: C.muted }}>{lang === "ar" ? "إضافة جديدة:" : "New:"}</span>
            <span className="font-semibold tabular-nums" style={{ color: C.success }}>{insertCount}</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="w-2 h-2 rounded-full" style={{ background: C.action }} />
            <span style={{ color: C.muted }}>{lang === "ar" ? "تحديث:" : "Update:"}</span>
            <span className="font-semibold tabular-nums" style={{ color: C.action }}>{updateCount}</span>
          </div>
          {skipCount > 0 && (
            <div className="flex items-center gap-2 text-sm">
              <span className="w-2 h-2 rounded-full" style={{ background: C.danger }} />
              <span style={{ color: C.muted }}>{lang === "ar" ? "أخطاء (تُتجاهل):" : "Errors (skipped):"}</span>
              <span className="font-semibold tabular-nums" style={{ color: C.danger }}>{skipCount}</span>
            </div>
          )}
        </div>

        {/* Table */}
        <div style={{ overflowY: "auto", flex: 1 }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ ...thS, width: 36, textAlign: "center" }}>#</th>
                  <th style={thS}>{lang === "ar" ? "الإجراء" : "Action"}</th>
                  <th style={thS}>{lang === "ar" ? "اسم المنتج" : "Product Name"}</th>
                  <th style={thS}>SKU</th>
                  <th style={thS}>{lang === "ar" ? "الفئة" : "Category"}</th>
                  <th style={thS}>{lang === "ar" ? "الوحدة" : "Unit"}</th>
                  <th style={{ ...thS, textAlign: "right" }}>{lang === "ar" ? "الكمية" : "Qty"}</th>
                  <th style={{ ...thS, textAlign: "right" }}>{lang === "ar" ? "سعر التكلفة" : "Cost"}</th>
                  <th style={{ ...thS, textAlign: "right" }}>{lang === "ar" ? "سعر البيع" : "Sell"}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const hasError = row.errors.length > 0;
                  const rowBg = hasError
                    ? "rgba(214,57,57,0.04)"
                    : row.action === "update"
                    ? "rgba(15,76,117,0.03)"
                    : "transparent";

                  return (
                    <>
                      <tr key={`r-${row.idx}`} style={{ background: rowBg }}>
                        <td style={{ ...tdS, textAlign: "center", color: C.mutedDim }}>{row.idx + 1}</td>
                        <td style={tdS}>
                          {hasError ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold"
                              style={{ background: C.danger + "18", color: C.danger }}
                            >
                              <AlertTriangle size={10} />
                              {lang === "ar" ? "خطأ" : "Error"}
                            </span>
                          ) : row.action === "insert" ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold"
                              style={{ background: C.success + "18", color: C.success }}
                            >
                              {lang === "ar" ? "جديد" : "New"}
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold"
                              style={{ background: C.action + "18", color: C.action }}
                            >
                              {lang === "ar" ? "تحديث" : "Update"}
                            </span>
                          )}
                        </td>
                        <td style={{ ...tdS, fontWeight: 500, color: hasError ? C.danger : C.text }}>
                          <div>{row.product_name || <span style={{ color: C.mutedDim }}>—</span>}</div>
                          {row.product_name_ar && (
                            <div className="text-[11px] mt-0.5" style={{ color: C.mutedDim, direction: "rtl" }}>
                              {row.product_name_ar}
                            </div>
                          )}
                        </td>
                        <td style={{ ...tdS, color: C.muted, fontFamily: "monospace" }}>
                          {row.sku ?? <span style={{ color: C.borderHi }}>—</span>}
                        </td>
                        <td style={{ ...tdS, color: C.muted }}>{row.category ?? <span style={{ color: C.borderHi }}>—</span>}</td>
                        <td style={{ ...tdS, color: C.muted }}>{row.unit ?? <span style={{ color: C.borderHi }}>—</span>}</td>
                        <td style={{ ...tdS, textAlign: "right", color: C.text, fontVariantNumeric: "tabular-nums" }}>{row.quantity_in_stock}</td>
                        <td style={{ ...tdS, textAlign: "right", color: C.mutedDim, fontVariantNumeric: "tabular-nums" }}>
                          {row.cost_price != null ? row.cost_price.toFixed(2) : <span style={{ color: C.borderHi }}>—</span>}
                        </td>
                        <td style={{ ...tdS, textAlign: "right", color: C.text, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                          {row.selling_price != null ? row.selling_price.toFixed(2) : <span style={{ color: C.borderHi }}>—</span>}
                        </td>
                      </tr>
                      {hasError && (
                        <tr key={`err-${row.idx}`} style={{ background: "rgba(214,57,57,0.04)" }}>
                          <td />
                          <td colSpan={8} style={{ ...tdS, paddingTop: 0, paddingBottom: 8 }}>
                            {row.errors.map((e, ei) => (
                              <div key={ei} className="flex items-start gap-1.5 text-[11px]" style={{ color: C.danger }}>
                                <AlertTriangle size={10} className="mt-0.5 shrink-0" />
                                <span>{e}</span>
                              </div>
                            ))}
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-4 shrink-0 flex-wrap"
          style={{ borderTop: `1px solid ${C.border}` }}
        >
          <p className="text-sm" style={{ color: C.muted }}>
            {validCount === 0
              ? (lang === "ar" ? "لا توجد صفوف صالحة للاستيراد." : "No valid rows to import.")
              : lang === "ar"
              ? `سيتم استيراد ${validCount} صف${skipCount > 0 ? ` (${skipCount} صف بأخطاء سيُتجاهل)` : ""}.`
              : `${validCount} row${validCount !== 1 ? "s" : ""} will be imported${skipCount > 0 ? ` (${skipCount} with errors will be skipped)` : ""}.`}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={confirming}
              className="px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
              style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}
            >
              {t("cancel", lang)}
            </button>
            <button
              onClick={onConfirm}
              disabled={confirming || validCount === 0}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
              style={{ background: C.action, color: "#ffffff" }}
            >
              {confirming ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
              {lang === "ar"
                ? `تأكيد الاستيراد (${validCount})`
                : `Confirm Import (${validCount})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Tab ─────────────────────────────────────────────────────────────────

export function InventoryTab({ lang }: { lang: Lang }) {
  const [items, setItems]               = useState<InventoryItem[]>([]);
  const [loading, setLoading]           = useState(true);
  const [search, setSearch]             = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [modalMode, setModalMode]       = useState<"new" | "edit" | null>(null);
  const [editItem, setEditItem]         = useState<InventoryItem | null>(null);
  const [saving, setSaving]             = useState(false);
  const [importing, setImporting]       = useState(false);
  const [confirmId, setConfirmId]       = useState<string | null>(null);
  const [feedback, setFeedback]         = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [importPreview, setImportPreview] = useState<{ rows: ImportRow[] } | null>(null);
  const [confirmingImport, setConfirmingImport] = useState(false);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef  = useRef<HTMLInputElement>(null);

  const isRTL = lang === "ar";

  function showFeedback(type: "success" | "error", msg: string) {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ type, msg });
    feedbackTimer.current = setTimeout(() => setFeedback(null), 6000);
  }

  const fetchItems = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("inventory")
      .select("*")
      .order("category", { ascending: true })
      .order("product_name", { ascending: true });
    if (error) {
      console.error("[InventoryTab] SELECT failed:", error);
    }
    setItems((data ?? []) as InventoryItem[]);
    setLoading(false);
  }, []);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  // Derived
  const categories = Array.from(new Set(items.map((i) => i.category).filter(Boolean))) as string[];

  const filtered = items.filter((item) => {
    if (statusFilter !== "all" && getStockStatus(item) !== statusFilter) return false;
    if (categoryFilter && item.category !== categoryFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        item.product_name.toLowerCase().includes(q) ||
        (item.product_name_ar ?? "").includes(q) ||
        (item.sku ?? "").toLowerCase().includes(q) ||
        (item.category ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalItems    = items.length;
  const inStockCount  = items.filter((i) => getStockStatus(i) === "in_stock").length;
  const lowStockCount = items.filter((i) => getStockStatus(i) === "low_stock").length;
  const outCount      = items.filter((i) => getStockStatus(i) === "out_of_stock").length;

  // Save (insert or update)
  async function handleSave(form: FormData) {
    if (!form.product_name.trim()) return;
    setSaving(true);
    const payload = {
      product_name:      form.product_name.trim(),
      product_name_ar:   form.product_name_ar.trim() || null,
      sku:               form.sku.trim() || null,
      category:          form.category.trim() || null,
      unit:              form.unit.trim() || null,
      quantity_in_stock: parseInt(form.quantity_in_stock) || 0,
      minimum_stock:     parseInt(form.minimum_stock) || 0,
      cost_price:        form.cost_price !== "" ? parseFloat(form.cost_price) : null,
      selling_price:     form.selling_price !== "" ? parseFloat(form.selling_price) : null,
      is_active:         form.is_active,
      notes:             form.notes.trim() || null,
    };
    let err;
    if (modalMode === "edit" && editItem) {
      ({ error: err } = await supabase
        .from("inventory")
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", editItem.id));
    } else {
      ({ error: err } = await supabase.from("inventory").insert(payload));
    }
    setSaving(false);
    if (err) {
      showFeedback("error", t("invSaveError", lang));
    } else {
      showFeedback("success", t("invSaved", lang));
      setModalMode(null);
      setEditItem(null);
      fetchItems();
    }
  }

  // Delete
  async function handleDelete(id: string) {
    const { error } = await supabase.from("inventory").delete().eq("id", id);
    setConfirmId(null);
    if (error) {
      showFeedback("error", t("invDeleteError", lang));
    } else {
      showFeedback("success", t("invDeleted", lang));
      setItems((prev) => prev.filter((i) => i.id !== id));
    }
  }

  // Excel import — step 1: parse file and show preview
  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setImporting(true);

    try {
      const buf  = await file.arrayBuffer();
      const wb   = XLSX.read(buf, { type: "array" });
      const ws   = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);

      if (!rawRows.length) {
        showFeedback("error", t("invImportNoRows", lang));
        setImporting(false);
        return;
      }

      // Parse each row
      const parsed = rawRows.map((row, idx) => parseImportRow(row, idx, lang));

      // Collect non-null SKUs to check for existing records
      const skusToCheck = parsed
        .filter((r) => r.sku != null && r.errors.length === 0)
        .map((r) => r.sku as string);

      let existingSkus = new Set<string>();
      if (skusToCheck.length > 0) {
        const { data: existing } = await supabase
          .from("inventory")
          .select("sku")
          .in("sku", skusToCheck);
        existingSkus = new Set((existing ?? []).map((e) => e.sku as string));
      }

      // Assign action per row
      const rows: ImportRow[] = parsed.map((r) => {
        if (r.errors.length > 0) {
          return { ...r, action: "skip" as const };
        }
        if (r.sku && existingSkus.has(r.sku)) {
          return { ...r, action: "update" as const };
        }
        return { ...r, action: "insert" as const };
      });

      setImportPreview({ rows });
    } catch (err) {
      console.error("[InventoryTab] Import parse error:", err);
      showFeedback("error", t("invImportError", lang));
    } finally {
      setImporting(false);
    }
  }

  // Excel import — step 2: confirm and write to Supabase
  async function handleConfirmImport() {
    if (!importPreview) return;
    setConfirmingImport(true);

    const validRows = importPreview.rows.filter((r) => r.errors.length === 0);
    const insertRows = validRows.filter((r) => r.action === "insert");
    const updateRows = validRows.filter((r) => r.action === "update");

    try {
      // Upsert all valid rows — onConflict: "sku" handles insert vs update automatically.
      // NULL SKUs always INSERT because NULL ≠ NULL in SQL UNIQUE constraints.
      const payload = validRows.map(makeImportPayload);
      const { error: dbErr } = await supabase
        .from("inventory")
        .upsert(payload, { onConflict: "sku" });

      if (dbErr) {
        showFeedback("error", `${t("invImportError", lang)} (${dbErr.message})`);
      } else {
        const skipped = importPreview.rows.filter((r) => r.errors.length > 0).length;
        let msg = lang === "ar"
          ? `تم الاستيراد: ${insertRows.length} جديد، ${updateRows.length} تحديث`
          : `Imported: ${insertRows.length} created, ${updateRows.length} updated`;
        if (skipped > 0) {
          msg += lang === "ar" ? `، ${skipped} صف بأخطاء تُجوهل` : `, ${skipped} skipped (errors)`;
        }
        showFeedback("success", msg);
        fetchItems();
      }
    } catch (err) {
      console.error("[InventoryTab] Import upsert error:", err);
      showFeedback("error", t("invImportError", lang));
    } finally {
      setConfirmingImport(false);
      setImportPreview(null);
    }
  }

  const inp = inputStyle();

  // Table header/cell styles — InApp inventory pattern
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
    padding: "10px 12px",
    fontSize: 13,
    borderBottom: `1px solid ${C.borderLight}`,
    verticalAlign: "middle",
  };

  const statusOptions: { key: StatusFilter; color?: string }[] = [
    { key: "all" },
    { key: "in_stock",     color: C.success },
    { key: "low_stock",    color: C.warning },
    { key: "out_of_stock", color: C.danger  },
  ];
  const statusLabels: Record<StatusFilter, { ar: string; en: string }> = {
    all:          { ar: "الكل",        en: "All" },
    in_stock:     { ar: "متوفر",       en: "In Stock" },
    low_stock:    { ar: "منخفض",       en: "Low Stock" },
    out_of_stock: { ar: "نفد",          en: "Out of Stock" },
  };

  return (
    <div className="space-y-4" dir={isRTL ? "rtl" : "ltr"}>
      {/* Hidden file input for Excel import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Item modal */}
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

      {/* Import preview modal */}
      {importPreview && (
        <ImportPreviewModal
          rows={importPreview.rows}
          confirming={confirmingImport}
          lang={lang}
          onConfirm={handleConfirmImport}
          onClose={() => setImportPreview(null)}
        />
      )}

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 500, color: C.text, margin: 0, lineHeight: 1.25 }}>
            {t("invTitle", lang)}
          </h1>
          <p style={{ fontSize: 13, color: C.muted, margin: "4px 0 0" }}>
            {t("invSubtitle", lang)}
          </p>
        </div>
        <button
          onClick={() => setModalMode("new")}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold shrink-0"
          style={{ background: C.action, color: "#ffffff" }}
        >
          <Plus size={14} /> {t("invAddItem", lang)}
        </button>
      </div>

      {/* ── Feedback ── */}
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

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: t("invTotalItems", lang),    value: totalItems,    sub: `${categories.length} ${lang === "ar" ? "فئة" : "categories"}`,        color: C.text    },
          { label: t("invInStock", lang),       value: inStockCount,  sub: lang === "ar" ? "فوق الحد الأدنى" : "above minimum level",              color: C.success },
          { label: t("invLowStock", lang),      value: lowStockCount, sub: lang === "ar" ? "تحت الحد الأدنى" : "at or below minimum stock",        color: C.warning },
          { label: t("invOutOfStock", lang),    value: outCount,      sub: lang === "ar" ? "كمية صفر"        : "quantity is zero",                  color: C.danger  },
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
            <p style={{ fontSize: 28, fontWeight: 700, color: m.color, lineHeight: 1, marginBottom: 6, fontVariantNumeric: "tabular-nums" }}>
              {m.value}
            </p>
            <p style={{ fontSize: 12, color: C.mutedDim, margin: 0 }}>{m.sub}</p>
          </div>
        ))}
      </div>

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Search */}
        <div className="relative" style={{ maxWidth: 260, flex: "0 0 auto", width: "100%" }}>
          <Search
            size={13}
            className="absolute top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: C.mutedDim, [isRTL ? "right" : "left"]: 10 }}
          />
          <input
            style={{ ...inp, paddingLeft: isRTL ? 10 : 30, paddingRight: isRTL ? 30 : 10, width: "100%" }}
            placeholder={t("invSearchPlaceholder", lang)}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute top-1/2 -translate-y-1/2"
              style={{ color: C.mutedDim, [isRTL ? "left" : "right"]: 8 }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Right cluster */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Stock status filter */}
          <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
            {statusOptions.map((opt, idx) => (
              <button
                key={opt.key}
                onClick={() => setStatusFilter(opt.key)}
                className="px-2.5 py-1.5 text-xs font-medium transition-colors"
                style={{
                  background: statusFilter === opt.key ? (opt.color ? opt.color + "18" : C.actionDim) : "transparent",
                  color:      statusFilter === opt.key ? (opt.color ?? C.action) : C.muted,
                  borderRight: idx < statusOptions.length - 1 ? `1px solid ${C.border}` : "none",
                }}
              >
                {statusLabels[opt.key][lang]}
              </button>
            ))}
          </div>

          {/* Category filter */}
          {categories.length > 0 && (
            <select
              style={{ ...inp, maxWidth: 150 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">{t("invAllCategories", lang)}</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}

          {/* Download Template */}
          <button
            onClick={downloadTemplate}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{ background: "transparent", color: C.muted, border: `1px solid ${C.border}` }}
            title={lang === "ar" ? "تنزيل قالب Excel" : "Download Excel Template"}
          >
            <FileDown size={12} />
            {lang === "ar" ? "قالب Excel" : "Template"}
          </button>

          {/* Import Excel */}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-60"
            style={{ background: "transparent", color: C.action, border: `1px solid ${C.action}44` }}
          >
            {importing ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
            {t("invImportExcel", lang)}
          </button>

          {/* Export Excel */}
          <button
            onClick={() => exportToExcel(filtered)}
            disabled={filtered.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-40"
            style={{ background: "transparent", color: C.muted, border: `1px solid ${C.border}` }}
          >
            <Download size={12} /> {t("invExportExcel", lang)}
          </button>
        </div>
      </div>

      {/* ── Table ── */}
      <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={24} className="animate-spin" style={{ color: C.action }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center py-16 gap-2">
            <Boxes size={32} style={{ color: C.borderHi }} />
            <p className="text-sm text-center" style={{ color: C.mutedDim }}>
              {items.length === 0 ? t("invNoItems", lang) : t("invNoResults", lang)}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: 36, textAlign: "center" }}>#</th>
                  <th style={thStyle}>{t("invProductNameEn", lang)}</th>
                  <th style={thStyle}>{t("invSku", lang)}</th>
                  <th style={thStyle}>{t("category", lang)}</th>
                  <th style={thStyle}>{t("invUnit", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("invQtyInStock", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("invMinStock", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("invCostPrice", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>{t("invSellingPrice", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "center" }}>{t("status", lang)}</th>
                  <th style={{ ...thStyle, textAlign: "center", width: 80 }}>{t("actions", lang)}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item, idx) => {
                  const status = getStockStatus(item);
                  const qtyColor =
                    status === "out_of_stock" ? C.danger :
                    status === "low_stock"    ? C.warning :
                    C.success;
                  return (
                    <tr
                      key={item.id}
                      style={{ background: C.surface }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = C.surface2; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = C.surface; }}
                    >
                      <td style={{ ...tdStyle, textAlign: "center", color: C.mutedDim }}>{idx + 1}</td>

                      <td style={{ ...tdStyle, fontWeight: 600, color: C.text, maxWidth: 200 }}>
                        <div className="truncate">{item.product_name}</div>
                        {item.product_name_ar && (
                          <div className="truncate text-[11px] mt-0.5" style={{ color: C.mutedDim, direction: "rtl", textAlign: isRTL ? "left" : "right" }}>
                            {item.product_name_ar}
                          </div>
                        )}
                      </td>

                      <td style={{ ...tdStyle, color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                        {item.sku
                          ? <span className="px-1.5 py-0.5 rounded text-[11px] font-mono" style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.muted }}>{item.sku}</span>
                          : <span style={{ color: C.borderHi }}>—</span>}
                      </td>

                      <td style={{ ...tdStyle, color: C.muted }}>
                        {item.category
                          ? <span className="px-2 py-0.5 rounded text-[11px] font-medium" style={{ background: C.actionDim, color: C.action }}>{item.category}</span>
                          : <span style={{ color: C.borderHi }}>—</span>}
                      </td>

                      <td style={{ ...tdStyle, color: C.muted }}>
                        {item.unit ?? <span style={{ color: C.borderHi }}>—</span>}
                      </td>

                      <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, color: qtyColor, fontVariantNumeric: "tabular-nums" }}>
                        {item.quantity_in_stock}
                      </td>

                      <td style={{ ...tdStyle, textAlign: "right", color: C.mutedDim, fontVariantNumeric: "tabular-nums" }}>
                        {item.minimum_stock}
                      </td>

                      <td style={{ ...tdStyle, textAlign: "right", color: C.mutedDim, fontVariantNumeric: "tabular-nums" }}>
                        {item.cost_price != null ? item.cost_price.toFixed(2) : <span style={{ color: C.borderHi }}>—</span>}
                      </td>

                      <td style={{ ...tdStyle, textAlign: "right", color: C.text, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {item.selling_price != null ? item.selling_price.toFixed(2) : <span style={{ color: C.borderHi }}>—</span>}
                      </td>

                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <StockBadge status={status} lang={lang} />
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
                              style={{ color: C.muted, border: "1px solid transparent" }}
                              onMouseEnter={(e) => { e.currentTarget.style.color = C.action; e.currentTarget.style.borderColor = C.action + "44"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.color = C.muted;  e.currentTarget.style.borderColor = "transparent"; }}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              onClick={() => setConfirmId(item.id)}
                              title={t("invDeleteItem", lang)}
                              className="p-1.5 rounded transition-colors"
                              style={{ color: C.muted, border: "1px solid transparent" }}
                              onMouseEnter={(e) => { e.currentTarget.style.color = C.danger; e.currentTarget.style.borderColor = C.danger + "44"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.color = C.muted;  e.currentTarget.style.borderColor = "transparent"; }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <p className={`text-xs ${isRTL ? "text-left" : "text-right"}`} style={{ color: C.mutedDim }}>
          {filtered.length} {lang === "ar" ? "صنف" : "items"}
          {items.length !== filtered.length && ` / ${items.length} ${lang === "ar" ? "إجمالي" : "total"}`}
        </p>
      )}
    </div>
  );
}
