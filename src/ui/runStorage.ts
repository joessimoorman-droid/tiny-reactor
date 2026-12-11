/**
 * Keeps the active run in localStorage so a reload or a trip to the title screen does not lose it.
 * Separate from the progression save; a finished ('over') run is never stored.
 */
import { MODULE_IDS, type RunState, type StorageLike } from '../game';

export const RUN_KEY = 'tiny-reactor/run/v1';

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Structural check of a parsed run; anything unexpected is rejected rather than repaired. */
export function isValidRun(raw: unknown): raw is RunState {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  const c = r.config as Record<string, unknown> | undefined;
  const okModule = (m: unknown) => m === null || MODULE_IDS.includes(m as never);
  return (
    (r.phase === 'running' || r.phase === 'offer' || r.phase === 'victory') &&
    !!c &&
    ['startingBase', 'startingEnergy', 'slotCount', 'luckLevel', 'rerolls'].every((k) => isNum(c[k])) &&
    Array.isArray(r.slots) &&
    r.slots.length === c.slotCount &&
    r.slots.every(okModule) &&
    Array.isArray(r.offer) &&
    r.offer.every((m) => m !== null && okModule(m)) &&
    (r.phase !== 'offer' || r.offer.length > 0) &&
    Array.isArray(r.history) &&
    typeof r.endless === 'boolean' &&
    typeof r.secured === 'boolean' &&
    ['seed', 'rngState', 'cycle', 'tick', 'energy', 'target', 'converterBonus', 'rerollsLeft', 'highestTick', 'highestCycleEnergy'].every(
      (k) => isNum(r[k]),
    )
  );
}

export function loadRun(storage: StorageLike | null = defaultStorage()): RunState | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(RUN_KEY);
    if (!text) return null;
    const run: unknown = JSON.parse(text);
    return isValidRun(run) ? run : null;
  } catch {
    return null;
  }
}

/** Stores the run, or clears it once the run is over. Never throws. */
export function storeRun(run: RunState | null, storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(RUN_KEY, run && run.phase !== 'over' ? JSON.stringify(run) : '');
  } catch {
    // Storage full or blocked: the run simply is not resumable.
  }
}
