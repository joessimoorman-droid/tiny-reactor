/** Permanent progression: Research Points, capped upgrades, lifetime stats. */

export type UpgradeId = 'ignition' | 'reroll' | 'luck' | 'precharge' | 'seventhSlot';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  description: string;
  /** Cost of each level; maxLevel = costs.length. */
  costs: number[];
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  ignition: { id: 'ignition', name: 'Ignition', description: '+1 starting base production per level.', costs: [4, 8, 14] },
  reroll: { id: 'reroll', name: 'Reroll', description: 'Reroll one upgrade offer once per run.', costs: [6] },
  luck: { id: 'luck', name: 'Lucky Lattice', description: 'Better rarity odds in offers per level.', costs: [5, 10, 18] },
  precharge: { id: 'precharge', name: 'Pre-charge', description: '+15 starting energy every cycle per level.', costs: [3, 6, 10] },
  seventhSlot: { id: 'seventhSlot', name: 'Seventh Slot', description: '+1 module slot.', costs: [50] },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export const RP_PER_CYCLE = 1;
export const RP_VICTORY_BONUS = 5;
export const RP_PER_ENDLESS_CYCLE = 1;

export const BASE_PRODUCTION = 2;
export const BASE_SLOTS = 6;
export const PRECHARGE_ENERGY = 15;

export type UpgradeLevels = Record<UpgradeId, number>;

export interface Stats {
  totalRuns: number;
  victories: number;
  highestCycle: number;
  highestTick: number;
  highestCycleEnergy: number;
  totalRpEarned: number;
}

export interface SaveData {
  version: 1;
  rp: number;
  upgrades: UpgradeLevels;
  stats: Stats;
  /** Ids of dismissed tutorial hints. */
  hintsSeen: string[];
}

export function defaultSave(): SaveData {
  return {
    version: 1,
    rp: 0,
    upgrades: { ignition: 0, reroll: 0, luck: 0, precharge: 0, seventhSlot: 0 },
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

/** Per-run parameters derived from permanent upgrades. */
export interface RunConfig {
  startingBase: number;
  /** Energy at the start of every cycle before Batteries. */
  startingEnergy: number;
  slotCount: number;
  luckLevel: number;
  rerolls: number;
}

export function runConfigFromUpgrades(upgrades: UpgradeLevels): RunConfig {
  return {
    startingBase: BASE_PRODUCTION + upgrades.ignition,
    startingEnergy: PRECHARGE_ENERGY * upgrades.precharge,
    slotCount: BASE_SLOTS + upgrades.seventhSlot,
    luckLevel: upgrades.luck,
    rerolls: upgrades.reroll,
  };
}

export const NO_UPGRADES: UpgradeLevels = defaultSave().upgrades;
export const MAX_UPGRADES: UpgradeLevels = Object.fromEntries(UPGRADE_IDS.map((id) => [id, maxLevel(id)])) as UpgradeLevels;

/** What a finished run reports to progression (see `runSummary` in run.ts). */
export interface RunSummary {
  victory: boolean;
  /** Cycles cleared among 1–10. */
  cyclesCleared: number;
  /** Cycles cleared after 10 (endless). */
  endlessCleared: number;
  /** Last cycle reached (the one that was failed / in progress). */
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
  { id: 'reactor', text: 'Your reactor makes energy every second. Reach the target before the 20-second cycle ends.' },
  { id: 'modules', text: 'After each cleared cycle, pick 1 of 3 modules. Energy resets each cycle, modules stay.' },
  { id: 'slots', text: 'You have limited slots. Copies stack, and modules combine: hover a module to see exactly how.' },
] as const;
