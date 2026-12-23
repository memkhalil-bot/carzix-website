import { useEffect, useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { Loader2, Package, Filter } from "lucide-react";
import DilutionCalculator from "@/components/DilutionCalculator";
import RequestQuoteModal from "@/components/RequestQuoteModal";
import Seo from "@/components/Seo";
import { websiteSupabase as supabase } from "@/lib/supabase";
import { trackEvent } from "@/lib/analytics";
import { trackEvent as trackInternalEvent } from "@/lib/internalAnalytics";
import type { Product } from "@/lib/types";
import { fadeUp, stagger, fadeScale } from "@/lib/motion";
import { useLang } from "@/contexts/LanguageContext";
import { staticProducts, staticCategories } from "@/lib/products";
import {
  type DisplayProduct,
  isDbProduct,
  productName,
  productDesc,
  productCat,
  productImage,
  productSizes,
  productSlug,
} from "@/lib/productHelpers";

export default function Products() {
  const { t, isAr } = useLang();
  const [dbProducts, setDbProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("all");
  const [modalProduct, setModalProduct] = useState<DisplayProduct | null>(null);

  useEffect(() => {
    supabase
      .from("website_catalog")
      .select("*")
      .eq("status", "active")
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })
      .then(
        ({ data }) => {
          if (data && data.length > 0) setDbProducts(data);
          setLoading(false);
        },
        () => setLoading(false)
      );
  }, []);

  const useStatic = dbProducts.length === 0;
  const allProducts: DisplayProduct[] = useStatic ? staticProducts : dbProducts;

  const filtered =
    activeCategory === "all"
      ? allProducts
      : allProducts.filter((p) => p.category === activeCategory);

  const cats = useStatic
    ? staticCategories
    : [
        { id: "all", nameEn: "All Products", nameAr: "جميع المنتجات" },
        ...Array.from(new Set(dbProducts.map((p) => p.category).filter(Boolean))).map((c) => ({
          id: c,
          nameEn: c,
          nameAr: c,
        })),
      ];

  function openModal(product: DisplayProduct) {
    trackEvent("click_request_quote", {
      product_name: productName(product, isAr),
      source_page: "/products",
    });
    trackInternalEvent("quote_click", {
      product_id: isDbProduct(product) ? product.id : null,
      product_name: isDbProduct(product) ? product.name : product.nameEn,
      category: productCat(product),
      source: "product_card",
    });
    setModalProduct(product);
  }

  function closeModal() {
    setModalProduct(null);
  }

  const productJsonLd = !loading
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: filtered.slice(0, 24).map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "Product",
            name: productName(p, isAr),
            description: productDesc(p, isAr) || undefined,
            image: productImage(p) || undefined,
            category: productCat(p) || undefined,
            brand: { "@type": "Brand", name: "CARZIX" },
          },
        })),
      }
    : undefined;

  return (
    <>
      <Seo
        title={t("Our Products", "منتجاتنا")}
        description={t(
          "Browse CARZIX's full range of professional-grade car care concentrates — shampoos, polishes, glass and interior cleaners, tire care, and more.",
          "تصفح كتالوج CARZIX الكامل من منتجات العناية بالسيارات الاحترافية — شامبوهات وتلميع ومنظفات زجاج وداخلية وعناية بالكفرات والمزيد."
        )}
        jsonLd={productJsonLd}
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
          <motion.h1 variants={fadeUp} className="text-5xl sm:text-6xl font-black text-white mb-5">
            {t("Our Products", "منتجاتنا")}
          </motion.h1>
          <motion.p variants={fadeUp} className="text-white/50 max-w-xl mx-auto text-lg">
            {t(
              "Professional-grade detailing and car care products for every need — shampoos, polishes, interior care, glass, and tires.",
              "منتجات تفصيل وعناية سيارات احترافية لكل احتياج — شامبوهات وتلميع وعناية داخلية وزجاج وكفرات."
            )}
          </motion.p>
        </motion.div>
      </section>

      {/* Filter bar */}
      <div className="bg-zinc-950 border-y border-white/8 sticky top-16 lg:top-20 z-30">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex items-center gap-3 overflow-x-auto py-3 scrollbar-none">
            <Filter size={14} className="text-white/30 shrink-0" />
            {cats.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`shrink-0 px-4 py-1.5 rounded text-sm font-medium transition-colors ${
                  activeCategory === cat.id
                    ? "bg-[#0D4261] text-white"
                    : "text-white/50 hover:text-white"
                }`}
              >
                {isAr ? cat.nameAr : cat.nameEn}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Products grid */}
      <section className="py-16 bg-black min-h-[50vh]">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {loading ? (
            <div className="flex justify-center py-24">
              <Loader2 size={32} className="text-[#0D4261] animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center py-24 text-center">
              <Package size={40} className="text-white/20 mb-4" />
              <p className="text-white/40">{t("No products found.", "لم يتم العثور على منتجات.")}</p>
            </div>
          ) : (
            <motion.div
              key={activeCategory}
              initial="hidden"
              animate="show"
              variants={stagger}
              className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
            >
              {filtered.map((product, i) => (
                <motion.div
                  key={isDbProduct(product) ? product.id : product.id}
                  variants={fadeScale}
                  custom={i}
                  className="group glass card-shine flex flex-col rounded-xl overflow-hidden hover:border-[#0D4261]/45 hover:shadow-[0_4px_32px_rgba(13,66,97,0.14)] transition-all duration-300"
                >
                  {/* Image */}
                  <div className="relative h-52 bg-zinc-900 overflow-hidden">
                    {productImage(product) ? (
                      <img
                        src={productImage(product)!}
                        alt={productName(product, isAr)}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black">
                        <div className="text-center">
                          <div className="w-14 h-14 rounded-full bg-[#0D4261]/15 border border-[#0D4261]/30 flex items-center justify-center mx-auto mb-2">
                            <span className="text-[#A29475] font-black text-lg">CZ</span>
                          </div>
                        </div>
                      </div>
                    )}
                    {productCat(product) && (
                      <span className="absolute top-3 start-3 px-2 py-0.5 bg-black/70 text-[#A29475] text-xs rounded">
                        {productCat(product)}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex flex-col flex-1 p-5">
                    <Link href={`/products/${productSlug(product, allProducts)}`}>
                      <h3 className="text-white font-bold text-base mb-1.5 leading-snug hover:text-[#A29475] transition-colors cursor-pointer">
                        {productName(product, isAr)}
                      </h3>
                    </Link>
                    {isDbProduct(product) && product.dilution_ratio && (
                      <div className="mb-2.5">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0D4261]/20 border border-[#A29475]/35 text-xs font-bold">
                          <span className="text-white/35 font-medium">{t("Dilution:", "نسبة التخفيف:")}</span>
                          <span className="text-[#A29475] tracking-wider">{product.dilution_ratio}</span>
                        </span>
                      </div>
                    )}
                    {productDesc(product, isAr) && (
                      <p className="text-white/40 text-xs leading-relaxed mb-3 flex-1 line-clamp-2">
                        {productDesc(product, isAr)}
                      </p>
                    )}
                    {productSizes(product).length > 0 && (
                      <div className="flex items-center flex-wrap gap-1.5 mb-2 text-[10px]">
                        <span className="text-white/35 font-medium">{t("Sizes:", "الأحجام:")}</span>
                        <span className="text-white/55 font-mono tracking-wide">
                          {productSizes(product).join(" | ")}
                        </span>
                      </div>
                    )}
                    {isDbProduct(product) && product.suitable_for && (
                      <div className="flex flex-wrap gap-1 mb-3">
                        {product.suitable_for.split(/[,،]/).map((s, si) => (
                          <span key={si} className="px-2 py-0.5 bg-white/4 border border-white/10 text-white/40 text-[10px] rounded">
                            {s.trim()}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-auto pt-1">
                      <div className="mb-3">
                        {isDbProduct(product) && product.price != null ? (
                          <span className="text-[#A29475] font-bold text-sm">
                            QAR {product.price.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-white/30 text-xs">{t("Contact for price", "تواصل للسعر")}</span>
                        )}
                      </div>
                      <button
                        onClick={() => openModal(product)}
                        className="w-full py-2.5 btn-cta text-[#111827] text-sm font-bold rounded"
                      >
                        {t("Request Bulk Order for Your Center", "طلب كمية تجارية لمركزك")}
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}
        </div>
      </section>

      {/* ── Dilution Calculator ── */}
      <DilutionCalculator />

      {/* ── Request Quote Modal ── */}
      <RequestQuoteModal product={modalProduct} onClose={closeModal} />
    </>
  );
}
