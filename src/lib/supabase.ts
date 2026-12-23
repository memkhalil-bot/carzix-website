import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

// Public site uses the exact same ERP project; never fall back to the legacy project.
const url = import.meta.env.VITE_ERP_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_ERP_SUPABASE_ANON_KEY as string | undefined;
const expectedOrigin = "https://bmhzbdmnjmukldfxjkkq.supabase.co";
const configured = !!url && !!key && (!import.meta.env.PROD || url.replace(/\/$/,"")===expectedOrigin);
if (!configured) console.error("[Website] ERP database configuration missing or not allowed");
export const websiteSupabase = createClient(configured?url!: "https://placeholder.supabase.co", configured?key!: "placeholder-anon-key", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "carzix-website-anonymous" }
});
// Retain source compatibility of the retired admin components; their routes now redirect to ERP.
export const supabase = websiteSupabase as unknown as SupabaseClient<Database>;
