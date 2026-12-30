// Exact, project-owned HTTPS origins. Keep the hosted project available for rollback
// while the migrated CARZIX instance is validated on Contabo.
const hostedSupabaseOrigin = 'https://bmhzbdmnjmukldfxjkkq.supabase.co';
const approvedProductionOrigins = new Set([
  hostedSupabaseOrigin,
  'https://carzix-api-185-217-126-247.nip.io',
  'https://api.carzix.qa',
]);

export function isErpSupabaseConfigured(
  url: string | undefined,
  key: string | undefined,
  production: boolean,
): boolean {
  if (!url || !key) return false;
  return !production || approvedProductionOrigins.has(url.replace(/\/$/, ''));
}

// Vercel telemetry endpoints are not served by the self-hosted Contabo app.
// Keep the hosted configuration intact for rollback during migration.
export function shouldEnableVercelTelemetry(
  url: string | undefined,
  production: boolean,
): boolean {
  return production && url?.replace(/\/$/, '') === hostedSupabaseOrigin;
}
