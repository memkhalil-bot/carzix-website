import { useEffect, useState, useCallback } from "react";
import { Plus, RefreshCw, Pencil, Check, X, Trash2, Star, Package } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { C } from "@/components/admin/theme";
import type { Lang } from "@/components/admin/theme";
import { t } from "@/components/admin/i18n";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { MetricCard } from "@/components/admin/MetricCard";
import { BentoGrid } from "@/components/admin/BentoGrid";
import { Th, Td, TableWrap, EmptyState, LoadingState } from "@/components/admin/AdminTable";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { AdminCard } from "@/components/admin/AdminCard";
import { ConfirmModal } from "@/components/admin/ConfirmModal";
import { productStatusBadgeColor } from "../requestStatus";
import { ProductModal, type Product } from "./ProductModal";

export function ProductsTab({ lang }: { lang: Lang }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("products")
      .select("*")
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false });
    setProducts((data ?? []) as Product[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleStatus(id: string, current: string | null) {
    const next = current === "active" ? "inactive" : "active";
    await supabase.from("products").update({ status: next }).eq("id", id);
    setProducts((prev) => prev.map((p) => p.id === id ? { ...p, status: next } : p));
  }

  async function toggleFeatured(id: string, current: boolean | null | undefined) {
    const next = !current;
    await supabase.from("products").update({ is_featured: next }).eq("id", id);
    setProducts((prev) => prev.map((p) => p.id === id ? { ...p, is_featured: next } : p));
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await supabase.from("products").delete().eq("id", deleteTarget);
    setProducts((prev) => prev.filter((p) => p.id !== deleteTarget));
    setDeleteTarget(null);
  }

  function openAdd() {
    setEditTarget(null);
    setModalOpen(true);
  }

  function openEdit(p: Product) {
    setEditTarget(p);
    setModalOpen(true);
  }

  function handleSaved() {
    setModalOpen(false);
    setEditTarget(null);
    load();
  }

  const activeCount = products.filter((p) => p.status === "active").length;
  const inactiveCount = products.length - activeCount;
  const featuredCount = products.filter((p) => p.is_featured).length;

  return (
    <div>
      <SectionHeader
        title={t("products", lang)}
        count={products.length}
        icon={<Package size={15} />}
        actions={
          <>
            <button onClick={openAdd}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors"
              style={{ background: C.action, color: "#FFFFFF" }}>
              <Plus size={14} /> {t("addProduct", lang)}
            </button>
            <button onClick={load} disabled={loading}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
              style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
          </>
        }
      />

      {!loading && products.length > 0 && (
        <div className="mb-5">
          <BentoGrid>
            <MetricCard label={t("totalProducts", lang)} value={products.length} accent={C.brand} icon={<Package size={16} />} size="hero" />
            <MetricCard label={t("active", lang)} value={activeCount} accent={C.success} icon={<Check size={16} />} />
            <MetricCard label={t("inactiveProducts", lang)} value={inactiveCount} accent={C.muted} icon={<X size={16} />} />
            <MetricCard label={t("featuredProducts", lang)} value={featuredCount} accent={C.warning} icon={<Star size={16} />} />
          </BentoGrid>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : products.length === 0 ? (
        <EmptyState message={t("noProducts", lang)} />
      ) : (
        <>
        <div className="md:hidden space-y-3">
          {products.map((p) => (
            <AdminCard key={p.id} padding="sm">
              <div className="flex items-start gap-3">
                {p.image_url ? (
                  <img src={p.image_url} alt={p.name} className="h-12 w-12 object-cover rounded-lg shrink-0"
                    style={{ border: `1px solid ${C.border}` }}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                ) : (
                  <div className="h-12 w-12 rounded-lg flex items-center justify-center text-xs shrink-0"
                    style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}>
                    —
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-sm truncate" style={{ color: C.text }}>{p.name}</p>
                    <StatusBadge color={productStatusBadgeColor(p.status)}>
                      {p.status === "active" ? t("active", lang) : t("inactive", lang)}
                    </StatusBadge>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: C.muted }}>
                    {p.category ?? "—"} · {t("displayOrder", lang)}: {p.display_order ?? 999}
                  </p>
                  {p.price != null && (
                    <p className="text-xs mt-0.5 font-medium" style={{ color: C.warning }}>QAR {p.price.toLocaleString()}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-3">
                <button onClick={() => toggleFeatured(p.id, p.is_featured)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium"
                  style={{
                    background: p.is_featured ? "#F59E0B15" : C.surface2,
                    color:      p.is_featured ? C.warning   : C.muted,
                    border:     `1px solid ${p.is_featured ? "#F59E0B30" : C.border}`,
                  }}>
                  <Star size={12} fill={p.is_featured ? C.warning : "none"} />
                  {p.is_featured ? t("featured", lang) : "—"}
                </button>
                <button onClick={() => openEdit(p)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
                  style={{ background: "#1565A015", color: C.info, border: "1px solid #1565A030" }}>
                  <Pencil size={12} /> {t("edit", lang)}
                </button>
                <button onClick={() => toggleStatus(p.id, p.status ?? null)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
                  style={{
                    background: p.status === "active" ? "rgba(214,57,57,0.08)" : "rgba(47,179,68,0.08)",
                    color:      p.status === "active" ? C.danger     : C.success,
                    border:     `1px solid ${p.status === "active" ? "rgba(214,57,57,0.20)" : "rgba(47,179,68,0.20)"}`,
                  }}>
                  {p.status === "active"
                    ? <><X size={12} /> {t("deactivate", lang)}</>
                    : <><Check size={12} /> {t("activate", lang)}</>}
                </button>
                <button onClick={() => setDeleteTarget(p.id)}
                  className="p-1.5 rounded text-xs ml-auto"
                  style={{ color: C.danger, background: "rgba(214,57,57,0.08)", border: "1px solid rgba(214,57,57,0.20)" }}>
                  <Trash2 size={13} />
                </button>
              </div>
            </AdminCard>
          ))}
        </div>
        <div className="hidden md:block">
        <TableWrap>
          <thead>
            <tr>
              <Th lang={lang}>{t("thumbnail", lang)}</Th>
              <Th lang={lang}>{t("name", lang)}</Th>
              <Th lang={lang}>{t("category", lang)}</Th>
              <Th lang={lang}>{t("price", lang)}</Th>
              <Th lang={lang}>{t("displayOrder", lang)}</Th>
              <Th lang={lang}>{t("featured", lang)}</Th>
              <Th lang={lang}>{t("status", lang)}</Th>
              <Th lang={lang}>{t("actions", lang)}</Th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} style={{ background: C.surface }}>
                <Td>
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-10 w-10 object-cover rounded-lg"
                      style={{ border: `1px solid ${C.border}` }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  ) : (
                    <div className="h-10 w-10 rounded-lg flex items-center justify-center text-xs"
                      style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}` }}>
                      —
                    </div>
                  )}
                </Td>
                <Td>
                  <div>
                    <p className="font-medium">{p.name}</p>
                    {p.name_ar && <p className="text-xs mt-0.5" style={{ color: C.muted, direction: "rtl" }}>{p.name_ar}</p>}
                  </div>
                </Td>
                <Td><span style={{ color: C.muted }}>{p.category}</span></Td>
                <Td>
                  {p.price != null
                    ? <span style={{ color: C.warning }}>QAR {p.price.toLocaleString()}</span>
                    : <span style={{ color: C.muted }}>—</span>}
                </Td>
                <Td><span style={{ color: C.muted }}>{p.display_order ?? 999}</span></Td>
                <Td>
                  <button onClick={() => toggleFeatured(p.id, p.is_featured)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium"
                    style={{
                      background: p.is_featured ? "#F59E0B15" : C.surface2,
                      color:      p.is_featured ? C.warning   : C.muted,
                      border:     `1px solid ${p.is_featured ? "#F59E0B30" : C.border}`,
                    }}>
                    <Star size={12} fill={p.is_featured ? C.warning : "none"} />
                    {p.is_featured ? t("featured", lang) : "—"}
                  </button>
                </Td>
                <Td>
                  <StatusBadge color={productStatusBadgeColor(p.status)}>
                    {p.status === "active" ? t("active", lang) : t("inactive", lang)}
                  </StatusBadge>
                </Td>
                <Td>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={() => openEdit(p)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
                      style={{ background: "#1565A015", color: C.info, border: "1px solid #1565A030" }}
                      title={t("edit", lang)}>
                      <Pencil size={12} /> {t("edit", lang)}
                    </button>
                    <button onClick={() => toggleStatus(p.id, p.status ?? null)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium"
                      style={{
                        background: p.status === "active" ? "rgba(214,57,57,0.08)" : "rgba(47,179,68,0.08)",
                        color:      p.status === "active" ? C.danger     : C.success,
                        border:     `1px solid ${p.status === "active" ? "rgba(214,57,57,0.20)" : "rgba(47,179,68,0.20)"}`,
                      }}>
                      {p.status === "active"
                        ? <><X size={12} /> {t("deactivate", lang)}</>
                        : <><Check size={12} /> {t("activate", lang)}</>}
                    </button>
                    <button onClick={() => setDeleteTarget(p.id)}
                      className="p-1.5 rounded text-xs"
                      style={{ color: C.danger, background: "rgba(214,57,57,0.08)", border: "1px solid rgba(214,57,57,0.20)" }}
                      title={t("delete", lang)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        </div>
        </>
      )}

      {modalOpen && (
        <ProductModal
          lang={lang}
          editProduct={editTarget}
          onClose={() => { setModalOpen(false); setEditTarget(null); }}
          onSaved={handleSaved}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          lang={lang}
          message={t("confirmDeleteProduct", lang)}
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
