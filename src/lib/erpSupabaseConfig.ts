// Exact, project-owned HTTPS origins. Keep the hosted project available for rollback
// while the migrated CARZIX instance is validated on Contabo.
const approvedProductionOrigins = new Set([
  'https://bmhzbdmnjmukldfxjkkq.supabase.co',
  'https://carzix-api-185-217-126-247.nip.io',
]);

export function isErpSupabaseConfigured(
  url: string | undefined,
  key: string | undefined,
  production: boolean,
): boolean {
  if (!url || !key) return false;
  return !production || approvedProductionOrigins.has(url.replace(/\/$/, ''));
}
