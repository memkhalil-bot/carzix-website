import { useEffect, useRef, useCallback } from 'react';

export const REFRESH_INTERVAL_MS = 60_000;

/** Refresh data without remounting pages, even after the browser throttles background timers. */
export function useMinuteRefresh(load: () => Promise<unknown>, enabled = true) {
  const latest = useRef(load);
  latest.current = load;
  const pending = useRef(false);
  const lastStarted = useRef(0);
  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    lastStarted.current = Date.now();
    try { await latest.current(); }
    catch (error) { console.warn('ERP background refresh failed', error); }
    finally { pending.current = false; }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const tick = () => {
      if (!document.hidden && Date.now() - lastStarted.current >= REFRESH_INTERVAL_MS) void refresh();
    };
    const timer = window.setInterval(tick, REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [enabled, refresh]);
  return refresh;
}
