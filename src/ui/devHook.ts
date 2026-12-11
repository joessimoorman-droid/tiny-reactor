/**
 * Development-only debug hook (window.__tinyReactor) used by the end-to-end script to read the
 * run state and drive the smart bot. Nothing is attached in production builds.
 */
export const devHook: Record<string, unknown> = {};

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __tinyReactor: typeof devHook }).__tinyReactor = devHook;
  void import('../game').then((game) => (devHook.game = game));
  void import('../sim/bots').then((bots) => (devHook.bots = bots));
}

/** Dev-only `?seed=123` URL parameter for deterministic runs; null otherwise. */
export function seedFromUrl(): number | null {
  if (!import.meta.env.DEV) return null;
  const raw = new URLSearchParams(window.location.search).get('seed');
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? n >>> 0 : null;
}
