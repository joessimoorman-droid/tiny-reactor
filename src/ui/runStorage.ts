/**
 * Keeps the active run in localStorage so a reload or a trip to the title screen does not lose it.
 * Separate from the progression save; a finished ('over') run is never stored.
 * The key is versioned: a run stored by an older version (different key or shape) is discarded.
 */
import { MAX_CORE_LEVEL, isCoreId, isPerkId, type RunState, type StorageLike } from '../game';

export const RUN_KEY = 'tiny-reactor/run/v2';
/** Keys used by older versions; cleared on load so stale runs never come back. */
export const OLD_RUN_KEYS = ['tiny-reactor/run/v1'];

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const isSlot = (m: unknown) => {
  if (m === null) return true;
  if (!m || typeof m !== 'object') return false;
  const c = m as Record<string, unknown>;
  return isCoreId(c.id) && Number.isInteger(c.level) && (c.level as number) >= 1 && (c.level as number) <= MAX_CORE_LEVEL;
};

/** Structural check of a parsed run; anything unexpected (including old formats) is rejected rather than repaired. */
export function isValidRun(raw: unknown): raw is RunState {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  const c = r.config as Record<string, unknown> | undefined;
  const mastery = c?.mastery as Record<string, unknown> | undefined;
  return (
    r.version === 2 &&
    (r.phase === 'running' || r.phase === 'offer' || r.phase === 'perk' || r.phase === 'victory') &&
    !!c &&
    ['startingBase', 'headStartSeconds', 'slotCount', 'luckLevel', 'rerolls', 'perkChoices'].every((k) => isNum(c[k])) &&
    Array.isArray(c.unlockedCores) &&
    c.unlockedCores.every(isCoreId) &&
    Array.isArray(c.unlockedPerks) &&
    c.unlockedPerks.every(isPerkId) &&
    !!mastery &&
    ['fission', 'control', 'pulse', 'grid', 'exotic'].every((k) => isNum(mastery[k])) &&
    Array.isArray(r.slots) &&
    r.slots.length >= 1 &&
    r.slots.length <= 12 &&
    r.slots.every(isSlot) &&
    Array.isArray(r.offer) &&
    r.offer.every(isCoreId) &&
    (r.phase !== 'offer' || r.offer.length > 0) &&
    Array.isArray(r.perkOffer) &&
    r.perkOffer.every(isPerkId) &&
    (r.phase !== 'perk' || r.perkOffer.length > 0) &&
    Array.isArray(r.perks) &&
    r.perks.every(isPerkId) &&
    Array.isArray(r.history) &&
    typeof r.endless === 'boolean' &&
    typeof r.secured === 'boolean' &&
    [
      'seed',
      'rngState',
      'cycle',
      'tick',
      'energy',
      'target',
      'critsThisStage',
      'rerollsLeft',
      'freeRerolls',
      'highestTick',
      'highestCycleEnergy',
    ].every((k) => isNum(r[k]))
  );
}

export function loadRun(storage: StorageLike | null = defaultStorage()): RunState | null {
  if (!storage) return null;
  try {
    for (const k of OLD_RUN_KEYS) if (storage.getItem(k)) storage.setItem(k, '');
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
