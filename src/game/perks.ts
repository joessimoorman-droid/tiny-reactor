/**
 * Perks: run-long passive effects. After clearing every 4th stage (4, 8, 12, 16, and 20, 24, …
 * when continuing into endless), after the core pick, the player picks 1 of 3 perks (4 with
 * research). A perk can be owned once per run. Some perks need research to be offered.
 */
import type { Rng } from './rng';

export type PerkId =
  | 'hotSpots'
  | 'warmStart'
  | 'freshStock'
  | 'refinedFuel'
  | 'harmonics'
  | 'momentum'
  | 'prospecting'
  | 'minimalism'
  | 'overpressure'
  | 'wideCatalogue'
  | 'rapidPrototyping'
  | 'crossLinking'
  | 'expansionBay'
  | 'prefabCores';

export const PERK_EVERY = 4;
export const PERK_CHOICES = 3;

/** Every perk number lives here; descriptions are built from it. */
export const PERK_RULES = {
  hotSpotsChance: 0.1,
  hotSpotsMult: 1,
  warmStartSecondsPerCore: 0.5,
  refinedFuelBase: 0.3,
  harmonicsMult: 1.5,
  momentumPerSecond: 0.03,
  prospectingLuck: 2,
  minimalismPerEmpty: 0.15,
  overpressureEvery: 10,
  overpressureMult: 3,
  wideCatalogueSize: 4,
  rapidPrototypingLevels: 2,
  prefabLevel: 2,
};

export interface PerkDef {
  id: PerkId;
  name: string;
  description: string;
  icon: string;
  /** Needs the Perk Library research level given (0 = always available). */
  libraryLevel: 0 | 1 | 2;
}

const P = PERK_RULES;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const PERKS: Record<PerkId, PerkDef> = {
  hotSpots: {
    id: 'hotSpots',
    name: 'Hot Spots',
    description: `+${pct(P.hotSpotsChance)} crit chance and +${P.hotSpotsMult} to the crit multiplier.`,
    icon: 'crit',
    libraryLevel: 0,
  },
  warmStart: {
    id: 'warmStart',
    name: 'Warm Start',
    description: `Start each stage with ${P.warmStartSecondsPerCore} seconds' worth of energy for every installed core.`,
    icon: 'battery',
    libraryLevel: 0,
  },
  freshStock: {
    id: 'freshStock',
    name: 'Fresh Stock',
    description: 'One free reroll on every core offer.',
    icon: 'reroll',
    libraryLevel: 0,
  },
  refinedFuel: {
    id: 'refinedFuel',
    name: 'Refined Fuel',
    description: `+${pct(P.refinedFuelBase)} base production (all of step 1).`,
    icon: 'bolt',
    libraryLevel: 0,
  },
  harmonics: {
    id: 'harmonics',
    name: 'Harmonics',
    description: `Pulse seconds produce ×${P.harmonicsMult}.`,
    icon: 'capacitor',
    libraryLevel: 0,
  },
  momentum: {
    id: 'momentum',
    name: 'Momentum',
    description: `+${pct(P.momentumPerSecond)} production for every second already elapsed in the stage.`,
    icon: 'rocket',
    libraryLevel: 0,
  },
  prospecting: {
    id: 'prospecting',
    name: 'Prospecting',
    description: `Core offers roll rarities as if Lucky Lattice were ${P.prospectingLuck} levels higher.`,
    icon: 'luck',
    libraryLevel: 0,
  },
  minimalism: {
    id: 'minimalism',
    name: 'Minimalism',
    description: `+${pct(P.minimalismPerEmpty)} production for every empty slot.`,
    icon: 'recycle',
    libraryLevel: 0,
  },
  overpressure: {
    id: 'overpressure',
    name: 'Overpressure',
    description: `Every ${P.overpressureEvery}th second produces ×${P.overpressureMult}.`,
    icon: 'gauge',
    libraryLevel: 1,
  },
  wideCatalogue: {
    id: 'wideCatalogue',
    name: 'Wide Catalogue',
    description: `Core offers show ${P.wideCatalogueSize} cards instead of 3.`,
    icon: 'cards',
    libraryLevel: 1,
  },
  rapidPrototyping: {
    id: 'rapidPrototyping',
    name: 'Rapid Prototyping',
    description: `Each upgrade raises a core by ${P.rapidPrototypingLevels} levels (still at most level 6).`,
    icon: 'upgrade',
    libraryLevel: 1,
  },
  crossLinking: {
    id: 'crossLinking',
    name: 'Cross-Linking',
    description: 'Set bonuses count one extra core in every category you have at least one core of.',
    icon: 'link',
    libraryLevel: 2,
  },
  expansionBay: {
    id: 'expansionBay',
    name: 'Expansion Bay',
    description: '+1 core slot for the rest of this run.',
    icon: 'slot',
    libraryLevel: 2,
  },
  prefabCores: {
    id: 'prefabCores',
    name: 'Prefab Cores',
    description: `Newly installed cores start at level ${P.prefabLevel}.`,
    icon: 'upgrade',
    libraryLevel: 2,
  },
};

export const PERK_IDS = Object.keys(PERKS) as PerkId[];

export function isPerkId(x: unknown): x is PerkId {
  return typeof x === 'string' && (PERK_IDS as string[]).includes(x);
}

/** Perks available with a Perk Library research level. */
export function perksForLibrary(level: number): PerkId[] {
  return PERK_IDS.filter((id) => PERKS[id].libraryLevel <= level);
}

/** Distinct random perks from `unlocked` that are not owned yet (fewer if the pool is small). */
export function generatePerkOffer(unlocked: readonly PerkId[], owned: readonly PerkId[], size: number, rng: Rng): PerkId[] {
  const pool = unlocked.filter((id) => !owned.includes(id));
  const out: PerkId[] = [];
  while (out.length < size && pool.length > 0) out.push(pool.splice(rng.int(pool.length), 1)[0]);
  return out;
}
