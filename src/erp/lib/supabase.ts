import { createClient } from '@supabase/supabase-js';

// Use ERP-specific vars if set; fall back to the shared project vars.
// This allows the ERP to run against the same Supabase project as the website
// until a dedicated ERP project is provisioned.
const SUPABASE_URL =
  (import.meta.env.VITE_ERP_SUPABASE_URL as string) ||
  (import.meta.env.VITE_SUPABASE_URL as string);
const SUPABASE_ANON =
  (import.meta.env.VITE_ERP_SUPABASE_ANON_KEY as string) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string);

if (!SUPABASE_URL || SUPABASE_URL.includes('placeholder')) {
  console.warn('[ERP] No valid Supabase URL found — auth will not work');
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
