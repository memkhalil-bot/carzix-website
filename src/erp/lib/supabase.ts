import { createClient } from '@supabase/supabase-js';

// These point to the NEW carzix-erp project (populated once project is created)
const SUPABASE_URL = import.meta.env.VITE_ERP_SUPABASE_URL as string;
const SUPABASE_ANON = import.meta.env.VITE_ERP_SUPABASE_ANON_KEY as string;

if (!SUPABASE_URL || !SUPABASE_ANON) {
  console.warn('[ERP] VITE_ERP_SUPABASE_URL / VITE_ERP_SUPABASE_ANON_KEY not set — running in demo mode');
}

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
