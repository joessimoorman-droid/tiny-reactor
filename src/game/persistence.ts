/**
 * localStorage persistence under one key. The save carries a `version`; older versions are
 * migrated (never wiped). Storage is injectable for tests.
 */
import { UPGRADE_IDS, UPGRADES, defaultSave, maxLevel, type SaveData, type UpgradeId } from './progression';

export const SAVE_KEY = 'tiny-reactor/save/v1';

/** v1 research costs, used to refund levels that no longer exist after migration. */
export const V1_UPGRADE_COSTS: Record<string, number[]> = {
  ignition: [4, 8, 14],
  reroll: [6],
  luck: [5, 10, 18],
  precharge: [3, 6, 10],
  seventhSlot: [50],
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
const level = (v: unknown) => Math.floor(num(v));

function readCommon(r: Record<string, unknown>, save: SaveData): void {
  save.rp = Math.floor(num(r.rp));
  const st = (r.stats ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(save.stats) as (keyof SaveData['stats'])[]) save.stats[k] = num(st[k]);
  if (Array.isArray(r.hintsSeen)) save.hintsSeen = r.hintsSeen.filter((h): h is string => typeof h === 'string');
}

/**
 * v1 → v2: keeps RP, stats, hints and every v1 upgrade that still exists (clamped to its new cap).
 * Levels that no longer exist (removed upgrades or levels above a lowered cap) are refunded at
 * their v1 cost. (Every v1 upgrade survives in v2; the refund path guards future changes.)
 */
export function migrateV1(r: Record<string, unknown>, v1Costs: Record<string, number[]> = V1_UPGRADE_COSTS): SaveData {
  const save = defaultSave();
  readCommon(r, save);
  const up = (r.upgrades ?? {}) as Record<string, unknown>;
  let refund = 0;
  for (const [id, costs] of Object.entries(v1Costs)) {
    const had = Math.min(costs.length, level(up[id]));
    const kept = id in UPGRADES ? Math.min(had, maxLevel(id as UpgradeId)) : 0;
    if (id in UPGRADES) save.upgrades[id as UpgradeId] = kept;
    for (let i = kept; i < had; i++) refund += costs[i];
  }
  save.rp += refund;
  return save;
}

/** Validates any parsed value into a current SaveData, migrating old versions; falls back field by field. */
export function sanitizeSave(raw: unknown): SaveData {
  const save = defaultSave();
  if (!raw || typeof raw !== 'object') return save;
  const r = raw as Record<string, unknown>;
  if (r.version === 1) return migrateV1(r);
  if (r.version !== 2) return save;
  readCommon(r, save);
  const up = (r.upgrades ?? {}) as Record<string, unknown>;
  for (const id of UPGRADE_IDS) save.upgrades[id] = Math.min(maxLevel(id), level(up[id]));
  return save;
}

/** Loads the save; missing, unreadable or corrupt data yields defaults. Never throws. */
export function loadSave(storage: StorageLike | null = defaultStorage()): SaveData {
  if (!storage) return defaultSave();
  try {
    const text = storage.getItem(SAVE_KEY);
    return text ? sanitizeSave(JSON.parse(text)) : defaultSave();
  } catch {
    return defaultSave();
  }
}

/** Writes the save. Returns false if storage is unavailable or full. Never throws. */
export function writeSave(save: SaveData, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}
