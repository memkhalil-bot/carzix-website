import { createClient } from '@supabase/supabase-js';
const url=import.meta.env.VITE_ERP_SUPABASE_URL as string|undefined;
const key=import.meta.env.VITE_ERP_SUPABASE_ANON_KEY as string|undefined;
const expectedOrigin='https://bmhzbdmnjmukldfxjkkq.supabase.co';
const configured=!!url&&!!key&&(!import.meta.env.PROD||url.replace(/\/$/,'')===expectedOrigin);
if(!configured)console.error('[ERP] Dedicated ERP database configuration is missing or invalid');
export const supabase=createClient(configured?url!:'https://placeholder.supabase.co',configured?key!:'placeholder-anon-key',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
