import { supabase } from '../lib/supabase';

export function getPortalLink(portalToken: string): string {
  return `${window.location.origin}/portal/${portalToken}`;
}

export async function fetchPortalActivity(quotationId: string): Promise<{
  portal_token: string | null;
  portal_viewed_at: string | null;
  portal_responded_at: string | null;
  portal_response: 'accepted' | 'rejected' | null;
  portal_rejection_reason: string | null;
} | null> {
  const { data, error } = await supabase
    .from('quotations')
    .select('portal_token, portal_viewed_at, portal_responded_at, portal_response, portal_rejection_reason')
    .eq('id', quotationId)
    .single();
  if (error) throw error;
  return data as typeof fetchPortalActivity extends () => Promise<infer T> ? Exclude<T, null> : never;
}
