// Only configured HTTPS images (or same-origin relative assets) are printed.
export function documentImageUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const base = typeof window === 'undefined' ? 'https://carzix.qa' : window.location.origin;
    const url = new URL(value, base);
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === base) ? url.href : null;
  } catch { return null; }
}
