import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/lib/types";
import type { Lang } from "@/components/admin/theme";

export type CompanySettings = Database["public"]["Tables"]["company_settings"]["Row"];
export const emptyCompany: CompanySettings = {
  id: true, legal_name_en: "", legal_name_ar: "", commercial_registration: "",
  address: "", email: "", phone: "", bank_name: "", iban: "", updated_at: "",
};
export function companyName(profile: CompanySettings | null, lang: Lang) {
  return (lang === "ar" ? profile?.legal_name_ar : profile?.legal_name_en) || "";
}
export function useCompanySettings() {
  const [profile, setProfile] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    supabase.from("company_settings").select("*").eq("id", true).maybeSingle().then(({data,error}) => {
      if (!active) return;
      setProfile(data); setError(error?.message ?? ""); setLoading(false);
    });
    return () => { active = false; };
  }, []);
  return {profile, loading, error};
}

export function CompanyIdentity({profile,lang}: {profile: CompanySettings | null;lang:Lang}) {
  const name = companyName(profile,lang);
  return <div style={{fontSize:12,lineHeight:1.65,color:"#555"}}>
    {name && <strong>{name}</strong>}
    {profile?.commercial_registration && <div>{lang === "ar" ? "السجل التجاري" : "CR"}: {profile.commercial_registration}</div>}
    {profile?.address && <div>{profile.address}</div>}
    {(profile?.email || profile?.phone) && <div>{[profile.email,profile.phone].filter(Boolean).join(" · ")}</div>}
  </div>;
}

type ImageItem = {product_id?:string|null;price_list_id?:string|null;inventory_id?:string|null};
export function useProductThumbnails(items: ImageItem[]) {
  const [images,setImages] = useState<Record<string,string>>({});
  const key = JSON.stringify(items.map(i => [i.product_id,i.price_list_id,i.inventory_id]));
  useEffect(() => {
    let active = true;
    async function load() {
      const ids: (string|null|undefined)[][] = JSON.parse(key);
      const inventoryIds = [...new Set(ids.map(i=>i[2]).filter((i):i is string=>!!i))];
      const inventory = inventoryIds.length ? await supabase.from("inventory").select("id,price_list_id").in("id",inventoryIds) : {data:[]};
      const inv = new Map((inventory.data ?? []).map(i=>[i.id,i.price_list_id]));
      const priceIds = [...new Set(ids.map(i=>i[1] || inv.get(i[2] || "")).filter((i):i is string=>!!i))];
      const prices = priceIds.length ? await supabase.from("price_list").select("id,product_id").in("id",priceIds) : {data:[]};
      const price = new Map((prices.data ?? []).map(i=>[i.id,i.product_id]));
      const productIds = [...new Set(ids.map(i=>i[0] || price.get(i[1] || inv.get(i[2] || "") || "")).filter((i):i is string=>!!i))];
      const products = productIds.length ? await supabase.from("products").select("id,image_url").in("id",productIds) : {data:[]};
      const product = new Map((products.data ?? []).map(i=>[i.id,i.image_url]));
      const result: Record<string,string> = {};
      for (const [p,l,v] of ids) {
        const url = product.get(p || price.get(l || inv.get(v || "") || "") || "");
        if (url) result[JSON.stringify([p,l,v])] = url;
      }
      if (active) setImages(result);
    }
    void load(); return () => {active=false;};
  },[key]);
  return (item:ImageItem) => images[JSON.stringify([item.product_id,item.price_list_id,item.inventory_id])];
}
export function ProductThumbnail({src}: {src?:string}) {
  return src ? <img src={src} alt="" width={42} height={42} style={{width:42,height:42,objectFit:"contain",display:"inline-block",verticalAlign:"middle",marginInlineEnd:8}} onError={e=>{e.currentTarget.style.display="none";}} /> : null;
}
