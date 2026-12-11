import { describe, expect, it } from 'vitest';
import { LOCKED_CORE_IDS } from './cores';
import { loadSave, migrateV1, sanitizeSave, SAVE_KEY, writeSave, type StorageLike } from './persistence';
import { PERK_IDS, PERKS, perksForLibrary } from './perks';
import {
  MAX_UPGRADES,
  NO_UPGRADES,
  TOTAL_RESEARCH_COST,
  UPGRADES,
  UPGRADE_IDS,
  canPurchase,
  defaultSave,
  markHintSeen,
  maxLevel,
  nextUpgradeCost,
  purchaseUpgrade,
  recordRun,
  rpForRun,
  runConfigFromUpgrades,
  type RunSummary,
  type SaveData,
} from './progression';

const summary = (over: Partial<RunSummary>): RunSummary => ({
  victory: false,
  cyclesCleared: 0,
  endlessCleared: 0,
  cycleReached: 1,
  highestTick: 0,
  highestCycleEnergy: 0,
  ...over,
});

const rich = (rp: number): SaveData => ({ ...defaultSave(), rp });

describe('research points', () => {
  it('1 per cleared stage, +10 for victory, +1 per endless stage', () => {
    expect(rpForRun(summary({ cyclesCleared: 0 }))).toBe(0);
    expect(rpForRun(summary({ cyclesCleared: 7 }))).toBe(7);
    expect(rpForRun(summary({ cyclesCleared: 20, victory: true }))).toBe(30);
    expect(rpForRun(summary({ cyclesCleared: 20, victory: true, endlessCleared: 3 }))).toBe(33);
  });

  it('recordRun awards RP and updates stats', () => {
    let save = defaultSave();
    ({ save } = recordRun(save, summary({ cyclesCleared: 4, cycleReached: 5, highestTick: 50, highestCycleEnergy: 300 })));
    const r = recordRun(save, summary({ cyclesCleared: 20, victory: true, cycleReached: 20, highestTick: 20, highestCycleEnergy: 9000 }));
    expect(r.rpEarned).toBe(30);
    expect(r.save.rp).toBe(34);
    expect(r.save.stats).toEqual({
      totalRuns: 2,
      victories: 1,
      highestCycle: 20,
      highestTick: 50,
      highestCycleEnergy: 9000,
      totalRpEarned: 34,
    });
  });
});

describe('research upgrades', () => {
  it('have increasing costs, groups, and a capped total', () => {
    for (const id of UPGRADE_IDS) {
      const c = UPGRADES[id].costs;
      expect(c.length).toBeGreaterThan(0);
      for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
    }
    expect(UPGRADE_IDS.filter((id) => UPGRADES[id].group === 'cores').map((id) => UPGRADES[id].unlocksCore).sort()).toEqual(
      [...LOCKED_CORE_IDS].sort(),
    );
    expect(UPGRADE_IDS.filter((id) => UPGRADES[id].group === 'categories')).toHaveLength(5);
    expect(UPGRADE_IDS.filter((id) => UPGRADES[id].group === 'perks')).toHaveLength(2);
    // Maxing everything takes many winning runs (30 RP each), not a handful.
    expect(TOTAL_RESEARCH_COST).toBeGreaterThan(15 * 30);
    expect(TOTAL_RESEARCH_COST).toBeLessThan(30 * 30);
  });

  it('purchase deducts RP and raises the level', () => {
    const s = purchaseUpgrade(rich(12), 'ignition');
    expect(s.upgrades.ignition).toBe(1);
    expect(s.rp).toBe(7);
    expect(nextUpgradeCost(s, 'ignition')).toBe(10);
  });

  it('cannot purchase without enough RP (returns the same save)', () => {
    const s = rich(3);
    expect(canPurchase(s, 'ignition')).toBe(false);
    expect(purchaseUpgrade(s, 'ignition')).toBe(s);
  });

  it('stops at the level cap', () => {
    let s = rich(5000);
    for (let i = 0; i < 10; i++) for (const id of UPGRADE_IDS) s = purchaseUpgrade(s, id);
    for (const id of UPGRADE_IDS) {
      expect(s.upgrades[id]).toBe(maxLevel(id));
      expect(nextUpgradeCost(s, id)).toBeNull();
      expect(canPurchase(s, id)).toBe(false);
    }
    expect(s.rp).toBe(5000 - TOTAL_RESEARCH_COST);
    expect(s.upgrades).toEqual(MAX_UPGRADES);
  });

  it('research shapes the run config', () => {
    expect(runConfigFromUpgrades(NO_UPGRADES)).toEqual({
      startingBase: 2,
      headStartSeconds: 0,
      slotCount: 6,
      luckLevel: 0,
      rerolls: 0,
      perkChoices: 3,
      unlockedCores: [],
      unlockedPerks: perksForLibrary(0),
      mastery: { fission: 0, control: 0, pulse: 0, grid: 0, exotic: 0 },
    });
    const max = runConfigFromUpgrades(MAX_UPGRADES);
    expect(max).toMatchObject({ startingBase: 5, headStartSeconds: 3, slotCount: 7, luckLevel: 3, rerolls: 2, perkChoices: 4 });
    expect(max.mastery).toEqual({ fission: 2, control: 2, pulse: 2, grid: 2, exotic: 2 });
    expect(max.unlockedPerks).toEqual(PERK_IDS);
  });

  it('Perk Library unlocks perks in two steps', () => {
    const l0 = perksForLibrary(0);
    const l1 = perksForLibrary(1);
    expect(l0.length).toBeGreaterThanOrEqual(4);
    expect(l1.length).toBe(l0.length + 3);
    expect(perksForLibrary(2)).toEqual(PERK_IDS);
    for (const p of PERK_IDS.filter((id) => !l0.includes(id))) expect(PERKS[p].libraryLevel).toBeGreaterThan(0);
  });

  it('marks tutorial hints once', () => {
    expect(markHintSeen(markHintSeen(defaultSave(), 'reactor'), 'reactor').hintsSeen).toEqual(['reactor']);
  });
});

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

/** A save exactly as v1 wrote it. */
const V1_SAVE = {
  version: 1,
  rp: 17,
  upgrades: { ignition: 2, reroll: 1, luck: 3, precharge: 1, seventhSlot: 1 },
  stats: { totalRuns: 12, victories: 4, highestCycle: 10, highestTick: 512, highestCycleEnergy: 4100, totalRpEarned: 160 },
  hintsSeen: ['reactor', 'modules'],
};

describe('persistence', () => {
  it('round-trips a v2 save under the key', () => {
    const storage = memoryStorage();
    let save = purchaseUpgrade(rich(40), 'perkLibrary');
    save = markHintSeen(save, 'slots');
    expect(writeSave(save, storage)).toBe(true);
    expect(Object.keys(storage.data)).toEqual([SAVE_KEY]);
    expect(loadSave(storage)).toEqual(save);
    expect(loadSave(storage).version).toBe(2);
  });

  it('migrates a v1 save: keeps RP, stats, hints and every surviving upgrade', () => {
    const s = loadSave(memoryStorage({ [SAVE_KEY]: JSON.stringify(V1_SAVE) }));
    expect(s.version).toBe(2);
    expect(s.rp).toBe(17);
    expect(s.stats).toEqual(V1_SAVE.stats);
    expect(s.hintsSeen).toEqual(['reactor', 'modules']);
    expect(s.upgrades).toMatchObject({ ignition: 2, reroll: 1, luck: 3, precharge: 1, seventhSlot: 1 });
    for (const id of UPGRADE_IDS.filter((i) => !(i in V1_SAVE.upgrades))) expect(s.upgrades[id]).toBe(0);
  });

  it('migration refunds removed upgrades and levels above a cap at their v1 cost', () => {
    // Every real v1 upgrade survives; simulate a removed upgrade and a lowered cap via the cost table.
    const costs = { ...{ ignition: [4, 8, 14, 20, 30] }, oldThing: [5, 7] };
    const s = migrateV1({ ...V1_SAVE, upgrades: { ignition: 5, oldThing: 2 } }, costs);
    expect(s.upgrades.ignition).toBe(3);
    expect(s.rp).toBe(17 + 20 + 30 + 5 + 7);
    // With the real table nothing is refunded and levels above v1's cap are ignored.
    expect(migrateV1({ ...V1_SAVE, upgrades: { ignition: 9 } })).toMatchObject({ rp: 17, upgrades: { ignition: 3 } });
  });

  it('migration is defensive about corrupt v1 fields', () => {
    const s = sanitizeSave({ version: 1, rp: -3, upgrades: { luck: 'x', precharge: 2.7, reroll: null }, stats: { victories: Infinity } });
    expect(s.rp).toBe(0);
    expect(s.upgrades).toMatchObject({ luck: 0, precharge: 2, reroll: 0 });
    expect(s.stats.victories).toBe(0);
    expect(s.version).toBe(2);
  });

  it('returns defaults when nothing is saved or storage is unavailable', () => {
    expect(loadSave(memoryStorage())).toEqual(defaultSave());
    expect(loadSave(null)).toEqual(defaultSave());
    expect(writeSave(defaultSave(), null)).toBe(false);
  });

  it('falls back to defaults on corrupt JSON or unknown version', () => {
    expect(loadSave(memoryStorage({ [SAVE_KEY]: '{not json' }))).toEqual(defaultSave());
    expect(loadSave(memoryStorage({ [SAVE_KEY]: '42' }))).toEqual(defaultSave());
    expect(loadSave(memoryStorage({ [SAVE_KEY]: 'null' }))).toEqual(defaultSave());
    expect(loadSave(memoryStorage({ [SAVE_KEY]: JSON.stringify({ ...defaultSave(), version: 99, rp: 5 }) }))).toEqual(defaultSave());
  });

  it('sanitizes invalid v2 fields individually', () => {
    const s = sanitizeSave({
      version: 2,
      rp: -5,
      upgrades: { ignition: 99, luck: 'x', precharge: 2.7, reroll: null, masteryPulse: 1 },
      stats: { totalRuns: 3, victories: Infinity, highestCycle: NaN },
      hintsSeen: ['reactor', 7, null],
    });
    expect(s.rp).toBe(0);
    expect(s.upgrades).toMatchObject({ ignition: 3, reroll: 0, luck: 0, precharge: 2, seventhSlot: 0, masteryPulse: 1 });
    expect(s.stats.totalRuns).toBe(3);
    expect(s.stats.victories).toBe(0);
    expect(s.stats.highestCycle).toBe(0);
    expect(s.hintsSeen).toEqual(['reactor']);
  });

  it('never throws when storage throws', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSave(broken)).toEqual(defaultSave());
    expect(writeSave(defaultSave(), broken)).toBe(false);
  });
});
