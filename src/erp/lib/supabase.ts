import { createClient } from '@supabase/supabase-js';
import { isErpSupabaseConfigured } from '../../lib/erpSupabaseConfig';
const url=import.meta.env.VITE_ERP_SUPABASE_URL as string|undefined;
const key=import.meta.env.VITE_ERP_SUPABASE_ANON_KEY as string|undefined;
const configured=isErpSupabaseConfigured(url,key,import.meta.env.PROD);
if(!configured)console.error('[ERP] Dedicated ERP database configuration is missing or invalid');
export const supabase=createClient(configured?url!:'https://placeholder.supabase.co',configured?key!:'placeholder-anon-key',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
