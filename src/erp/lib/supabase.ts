import { createClient } from '@supabase/supabase-js';

// Prefer dedicated ERP project vars; fall back to shared project vars in development only.
const ERP_URL  = import.meta.env.VITE_ERP_SUPABASE_URL as string;
const ERP_ANON = import.meta.env.VITE_ERP_SUPABASE_ANON_KEY as string;

const hasErpVars = !!ERP_URL && !ERP_URL.includes('placeholder');

if (!hasErpVars && import.meta.env.PROD) {
  // In a deployed environment (preview or production), dedicated ERP vars must be set.
  // Set VITE_ERP_SUPABASE_URL and VITE_ERP_SUPABASE_ANON_KEY on Vercel for preview deployments.
  console.error('[ERP] VITE_ERP_SUPABASE_URL is not configured for this deployment. ERP will not function correctly.');
}

const SUPABASE_URL = hasErpVars
  ? ERP_URL
  : (import.meta.env.VITE_SUPABASE_URL as string);
const SUPABASE_ANON = hasErpVars
  ? ERP_ANON
  : (import.meta.env.VITE_SUPABASE_ANON_KEY as string);

export const supabase = createClient(
  SUPABASE_URL || 'https://placeholder.supabase.co',
  SUPABASE_ANON || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);
