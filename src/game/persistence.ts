/** localStorage persistence under one versioned key. Storage is injectable for tests. */
import { UPGRADE_IDS, defaultSave, maxLevel, type SaveData } from './progression';

export const SAVE_KEY = 'tiny-reactor/save/v1';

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

/** Validates any parsed value into a SaveData, falling back to defaults field by field. */
export function sanitizeSave(raw: unknown): SaveData {
  const save = defaultSave();
  if (!raw || typeof raw !== 'object') return save;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return save;
  save.rp = Math.floor(num(r.rp));
  const up = (r.upgrades ?? {}) as Record<string, unknown>;
  for (const id of UPGRADE_IDS) save.upgrades[id] = Math.min(maxLevel(id), Math.floor(num(up[id])));
  const st = (r.stats ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(save.stats) as (keyof SaveData['stats'])[]) save.stats[k] = num(st[k]);
  if (Array.isArray(r.hintsSeen)) save.hintsSeen = r.hintsSeen.filter((h): h is string => typeof h === 'string');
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
