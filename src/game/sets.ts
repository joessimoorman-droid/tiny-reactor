/**
 * Categories and their set bonuses. A category's count is the number of installed cores of that
 * category (every copy counts once; levels do not count). Tiers at 2, 4 and 6 cores; only the
 * highest reached tier applies. Research mastery raises a category's bonus values by
 * MASTERY_PER_LEVEL per level. The Cross-Linking perk adds +1 to every category that has a core.
 */
import { CATEGORY_IDS, CORES, countCategories, fmtNum, fmtPct, type Category, type CoreId, type Slots } from './cores';
import type { PerkId } from './perks';

export interface SetTier {
  /** Installed cores of the category needed. */
  count: number;
  /** Bonus value before mastery (meaning depends on the category, see `describe`). */
  value: number;
}

export interface CategoryDef {
  id: Category;
  name: string;
  /** What the category's cores do, for the UI. */
  theme: string;
  /** Name of its set bonus. */
  setName: string;
  tiers: SetTier[];
  /** Plain text for a bonus value (already mastery-scaled). */
  describe: (value: number) => string;
}

/** Exotic set bonus: each 1.0 of value adds this much to the crit multiplier (value × 10). */
export const EXOTIC_CRIT_MULT_PER_VALUE = 10;
export const MASTERY_PER_LEVEL = 0.2;
export const MAX_MASTERY = 2;

export const CATEGORIES: Record<Category, CategoryDef> = {
  fission: {
    id: 'fission',
    name: 'Fission',
    theme: 'Flat base production.',
    setName: 'Critical Mass',
    tiers: [
      { count: 2, value: 0.8 },
      { count: 4, value: 1.8 },
      { count: 6, value: 3.2 },
    ],
    describe: (v) => `Fission cores' base production +${fmtPct(v)}.`,
  },
  control: {
    id: 'control',
    name: 'Control',
    theme: 'Steady bonuses and multipliers.',
    setName: 'Steady State',
    tiers: [
      { count: 2, value: 0.3 },
      { count: 4, value: 0.8 },
      { count: 6, value: 2 },
    ],
    describe: (v) => `×${fmtNum(1 + v)} production (steady multiplier).`,
  },
  pulse: {
    id: 'pulse',
    name: 'Pulse',
    theme: 'Big bursts on pulse seconds.',
    setName: 'Resonance',
    tiers: [
      { count: 2, value: 0.25 },
      { count: 4, value: 0.7 },
      { count: 6, value: 1.5 },
    ],
    describe: (v) => `Pulse seconds produce ×${fmtNum(1 + v)}.`,
  },
  grid: {
    id: 'grid',
    name: 'Grid',
    theme: 'Slots, copies and structure.',
    setName: 'Interconnect',
    tiers: [
      { count: 2, value: 0.12 },
      { count: 4, value: 0.2 },
      { count: 6, value: 0.32 },
    ],
    describe: (v) => `+${fmtPct(v)} production for every installed core.`,
  },
  exotic: {
    id: 'exotic',
    name: 'Exotic',
    theme: 'Chance, crits and the final multiplier.',
    setName: 'Quantum Luck',
    tiers: [
      { count: 2, value: 0.08 },
      { count: 4, value: 0.16 },
      { count: 6, value: 0.25 },
    ],
    describe: (v) => `+${fmtPct(v)} crit chance and +${fmtNum(v * EXOTIC_CRIT_MULT_PER_VALUE)} to the crit multiplier.`,
  },
};

export type Mastery = Record<Category, number>;
export const NO_MASTERY: Mastery = { fission: 0, control: 0, pulse: 0, grid: 0, exotic: 0 };

/** Active set bonus value per category (0 when no tier is reached). */
export type SetValues = Record<Category, number>;

export interface SetStatus {
  category: Category;
  name: string;
  setName: string;
  /** Installed cores of this category. */
  count: number;
  /** Count used for tiers (count + Cross-Linking). */
  effectiveCount: number;
  /** Index into tiers of the active tier, or -1. */
  activeTier: number;
  /** Active bonus value after mastery (0 if none). */
  value: number;
  /** Plain text of the active bonus, or null. */
  activeText: string | null;
  /** Next tier to reach: cores needed and its text, or null when maxed. */
  next: { count: number; text: string } | null;
  masteryLevel: number;
}

const scaled = (v: number, mastery: number) => v * (1 + MASTERY_PER_LEVEL * Math.max(0, mastery));

export function effectiveCategoryCounts(slots: Slots, perks: readonly PerkId[]): Record<Category, number> {
  const counts = countCategories(slots);
  if (perks.includes('crossLinking')) for (const c of CATEGORY_IDS) if (counts[c] > 0) counts[c]++;
  return counts;
}

/** Status of every category's set bonus: what is active and what the next tier gives. */
export function setBonusStatus(slots: Slots, perks: readonly PerkId[] = [], mastery: Mastery = NO_MASTERY): SetStatus[] {
  const raw = countCategories(slots);
  const eff = effectiveCategoryCounts(slots, perks);
  return CATEGORY_IDS.map((c) => {
    const def = CATEGORIES[c];
    const m = mastery[c] ?? 0;
    let activeTier = -1;
    def.tiers.forEach((t, i) => {
      if (eff[c] >= t.count) activeTier = i;
    });
    const value = activeTier >= 0 ? scaled(def.tiers[activeTier].value, m) : 0;
    const nextTier = def.tiers[activeTier + 1];
    return {
      category: c,
      name: def.name,
      setName: def.setName,
      count: raw[c],
      effectiveCount: eff[c],
      activeTier,
      value,
      activeText: activeTier >= 0 ? def.describe(value) : null,
      next: nextTier ? { count: nextTier.count, text: def.describe(scaled(nextTier.value, m)) } : null,
      masteryLevel: m,
    };
  });
}

export function setValues(slots: Slots, perks: readonly PerkId[] = [], mastery: Mastery = NO_MASTERY): SetValues {
  const out = { ...NO_MASTERY };
  for (const s of setBonusStatus(slots, perks, mastery)) out[s.category] = s.value;
  return out;
}

/** Category of a core (shortcut for UIs). */
export const categoryOf = (id: CoreId): Category => CORES[id].category;
