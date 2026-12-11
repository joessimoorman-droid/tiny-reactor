/** Permanent progression: Research Points, capped research upgrades, lifetime stats. */
import type { Category, CoreId } from './cores';
import { PERK_CHOICES, perksForLibrary, type PerkId } from './perks';
import type { Mastery } from './sets';

export type UpgradeId =
  | 'ignition'
  | 'reroll'
  | 'luck'
  | 'precharge'
  | 'seventhSlot'
  | 'perkLibrary'
  | 'perkChoice'
  | 'unlockThorium'
  | 'unlockCavity'
  | 'unlockSmartGrid'
  | 'unlockChain'
  | 'masteryFission'
  | 'masteryControl'
  | 'masteryPulse'
  | 'masteryGrid'
  | 'masteryExotic';

export type UpgradeGroup = 'reactor' | 'perks' | 'cores' | 'categories';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  description: string;
  group: UpgradeGroup;
  /** Cost of each level; maxLevel = costs.length. */
  costs: number[];
  /** Core unlocked by buying this (group 'cores'). */
  unlocksCore?: CoreId;
  /** Category whose set bonus this strengthens (group 'categories'). */
  category?: Category;
}

const mastery = (id: UpgradeId, category: Category, name: string): UpgradeDef => ({
  id,
  name: `${name} Mastery`,
  description: `${name} set bonus +20% stronger per level.`,
  group: 'categories',
  costs: [12, 30],
  category,
});

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  ignition: { id: 'ignition', name: 'Ignition', description: '+1 reactor base production per level.', group: 'reactor', costs: [5, 10, 20] },
  reroll: { id: 'reroll', name: 'Reroll', description: 'One free core-offer reroll per run, per level.', group: 'reactor', costs: [6, 25] },
  luck: { id: 'luck', name: 'Lucky Lattice', description: 'Better rarity odds in core offers per level.', group: 'reactor', costs: [6, 12, 24] },
  precharge: {
    id: 'precharge',
    name: 'Pre-charge',
    description: "Start every stage with 1 second's worth of energy per level.",
    group: 'reactor',
    costs: [4, 8, 14],
  },
  seventhSlot: { id: 'seventhSlot', name: 'Seventh Slot', description: '+1 core slot.', group: 'reactor', costs: [60] },
  perkLibrary: {
    id: 'perkLibrary',
    name: 'Perk Library',
    description: 'Adds new perks to the perk pool (3 per level).',
    group: 'perks',
    costs: [15, 40],
  },
  perkChoice: { id: 'perkChoice', name: 'Perk Scout', description: 'Choose from 4 perks instead of 3.', group: 'perks', costs: [30] },
  unlockThorium: {
    id: 'unlockThorium',
    name: 'Thorium Reserve',
    description: 'Unlocks the Thorium Reserve core (Fission).',
    group: 'cores',
    costs: [12],
    unlocksCore: 'thorium',
  },
  unlockCavity: {
    id: 'unlockCavity',
    name: 'Resonant Cavity',
    description: 'Unlocks the Resonant Cavity core (Pulse).',
    group: 'cores',
    costs: [25],
    unlocksCore: 'cavity',
  },
  unlockSmartGrid: {
    id: 'unlockSmartGrid',
    name: 'Smart Grid',
    description: 'Unlocks the Smart Grid core (Grid).',
    group: 'cores',
    costs: [18],
    unlocksCore: 'smartGrid',
  },
  unlockChain: {
    id: 'unlockChain',
    name: 'Chain Reaction',
    description: 'Unlocks the Chain Reaction core (Exotic).',
    group: 'cores',
    costs: [30],
    unlocksCore: 'chain',
  },
  masteryFission: mastery('masteryFission', 'fission', 'Fission'),
  masteryControl: mastery('masteryControl', 'control', 'Control'),
  masteryPulse: mastery('masteryPulse', 'pulse', 'Pulse'),
  masteryGrid: mastery('masteryGrid', 'grid', 'Grid'),
  masteryExotic: mastery('masteryExotic', 'exotic', 'Exotic'),
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export const RP_PER_CYCLE = 1;
export const RP_VICTORY_BONUS = 10;
export const RP_PER_ENDLESS_CYCLE = 1;

export const BASE_PRODUCTION = 2;
export const BASE_SLOTS = 6;
/** Seconds of energy/s granted at stage start per Pre-charge level. */
export const PRECHARGE_SECONDS = 1;

export type UpgradeLevels = Record<UpgradeId, number>;

export interface Stats {
  totalRuns: number;
  victories: number;
  highestCycle: number;
  highestTick: number;
  highestCycleEnergy: number;
  totalRpEarned: number;
}

export const SAVE_VERSION = 2;

export interface SaveData {
  version: 2;
  rp: number;
  upgrades: UpgradeLevels;
  stats: Stats;
  /** Ids of dismissed tutorial hints. */
  hintsSeen: string[];
}

export function defaultSave(): SaveData {
  return {
    version: 2,
    rp: 0,
    upgrades: Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as UpgradeLevels,
    stats: { totalRuns: 0, victories: 0, highestCycle: 0, highestTick: 0, highestCycleEnergy: 0, totalRpEarned: 0 },
    hintsSeen: [],
  };
}

export function maxLevel(id: UpgradeId): number {
  return UPGRADES[id].costs.length;
}

/** Cost of the next level, or null when maxed. */
export function nextUpgradeCost(save: SaveData, id: UpgradeId): number | null {
  const level = save.upgrades[id];
  return level < maxLevel(id) ? UPGRADES[id].costs[level] : null;
}

export function canPurchase(save: SaveData, id: UpgradeId): boolean {
  const cost = nextUpgradeCost(save, id);
  return cost !== null && save.rp >= cost;
}

/** Returns a new save with the level bought, or the same save object if not affordable/maxed. */
export function purchaseUpgrade(save: SaveData, id: UpgradeId): SaveData {
  const cost = nextUpgradeCost(save, id);
  if (cost === null || save.rp < cost) return save;
  return { ...save, rp: save.rp - cost, upgrades: { ...save.upgrades, [id]: save.upgrades[id] + 1 } };
}

/** Per-run parameters derived from research. JSON-safe (stored inside RunState). */
export interface RunConfig {
  /** Reactor base production (2 + Ignition). */
  startingBase: number;
  /** Seconds' worth of energy/s granted at every stage start (Pre-charge). */
  headStartSeconds: number;
  slotCount: number;
  luckLevel: number;
  rerolls: number;
  /** Perks shown per perk pick (3, or 4 with Perk Scout). */
  perkChoices: number;
  /** Research-locked cores that are unlocked. */
  unlockedCores: CoreId[];
  /** Perks that may be offered. */
  unlockedPerks: PerkId[];
  /** Mastery level per category (set bonus strength). */
  mastery: Mastery;
}

export function runConfigFromUpgrades(upgrades: UpgradeLevels): RunConfig {
  const u = (id: UpgradeId) => upgrades[id] ?? 0;
  return {
    startingBase: BASE_PRODUCTION + u('ignition'),
    headStartSeconds: PRECHARGE_SECONDS * u('precharge'),
    slotCount: BASE_SLOTS + u('seventhSlot'),
    luckLevel: u('luck'),
    rerolls: u('reroll'),
    perkChoices: PERK_CHOICES + u('perkChoice'),
    unlockedCores: UPGRADE_IDS.filter((id) => UPGRADES[id].unlocksCore && u(id) > 0).map((id) => UPGRADES[id].unlocksCore!),
    unlockedPerks: perksForLibrary(u('perkLibrary')),
    mastery: {
      fission: u('masteryFission'),
      control: u('masteryControl'),
      pulse: u('masteryPulse'),
      grid: u('masteryGrid'),
      exotic: u('masteryExotic'),
    },
  };
}

export const NO_UPGRADES: UpgradeLevels = defaultSave().upgrades;
export const MAX_UPGRADES: UpgradeLevels = Object.fromEntries(UPGRADE_IDS.map((id) => [id, maxLevel(id)])) as UpgradeLevels;

/** Total RP needed to max everything. */
export const TOTAL_RESEARCH_COST = UPGRADE_IDS.reduce((a, id) => a + UPGRADES[id].costs.reduce((x, y) => x + y, 0), 0);

/** What a finished run reports to progression (see `runSummary` in run.ts). */
export interface RunSummary {
  victory: boolean;
  /** Stages cleared among 1–20. */
  cyclesCleared: number;
  /** Stages cleared after 20 (endless). */
  endlessCleared: number;
  /** Last stage reached (the one that was failed / in progress). */
  cycleReached: number;
  highestTick: number;
  highestCycleEnergy: number;
}

export function rpForRun(r: RunSummary): number {
  return r.cyclesCleared * RP_PER_CYCLE + (r.victory ? RP_VICTORY_BONUS : 0) + r.endlessCleared * RP_PER_ENDLESS_CYCLE;
}

/** Applies a finished run: awards RP and updates stats. Call exactly once per run. */
export function recordRun(save: SaveData, r: RunSummary): { save: SaveData; rpEarned: number } {
  const rpEarned = rpForRun(r);
  const s = save.stats;
  return {
    rpEarned,
    save: {
      ...save,
      rp: save.rp + rpEarned,
      stats: {
        totalRuns: s.totalRuns + 1,
        victories: s.victories + (r.victory ? 1 : 0),
        highestCycle: Math.max(s.highestCycle, r.cycleReached),
        highestTick: Math.max(s.highestTick, r.highestTick),
        highestCycleEnergy: Math.max(s.highestCycleEnergy, r.highestCycleEnergy),
        totalRpEarned: s.totalRpEarned + rpEarned,
      },
    },
  };
}

export function markHintSeen(save: SaveData, hintId: string): SaveData {
  return save.hintsSeen.includes(hintId) ? save : { ...save, hintsSeen: [...save.hintsSeen, hintId] };
}

/** First-run hints, shown until dismissed (ids stored in `hintsSeen`). */
export const TUTORIAL_HINTS = [
  {
    id: 'reactor',
    text: "Your reactor makes energy every second. Meet the town's power demand before the 20-second stage ends.",
  },
  { id: 'modules', text: 'After each stage, pick a core. Drop it on a matching core to upgrade it, or on an empty slot to install a copy.' },
  { id: 'slots', text: 'Cores of the same category unlock set bonuses. Every 4 stages you also choose a perk.' },
] as const;
