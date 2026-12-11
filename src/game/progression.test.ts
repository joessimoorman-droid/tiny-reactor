import { describe, expect, it } from 'vitest';
import { loadSave, sanitizeSave, SAVE_KEY, writeSave, type StorageLike } from './persistence';
import {
  MAX_UPGRADES,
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
  it('1 per cleared cycle, +5 for victory, +1 per endless cycle', () => {
    expect(rpForRun(summary({ cyclesCleared: 0 }))).toBe(0);
    expect(rpForRun(summary({ cyclesCleared: 4 }))).toBe(4);
    expect(rpForRun(summary({ cyclesCleared: 10, victory: true }))).toBe(15);
    expect(rpForRun(summary({ cyclesCleared: 10, victory: true, endlessCleared: 3 }))).toBe(18);
  });

  it('recordRun awards RP and updates stats', () => {
    let save = defaultSave();
    ({ save } = recordRun(save, summary({ cyclesCleared: 4, cycleReached: 5, highestTick: 50, highestCycleEnergy: 300 })));
    const r = recordRun(save, summary({ cyclesCleared: 10, victory: true, cycleReached: 10, highestTick: 20, highestCycleEnergy: 2000 }));
    expect(r.rpEarned).toBe(15);
    expect(r.save.rp).toBe(19);
    expect(r.save.stats).toEqual({
      totalRuns: 2,
      victories: 1,
      highestCycle: 10,
      highestTick: 50,
      highestCycleEnergy: 2000,
      totalRpEarned: 19,
    });
  });
});

describe('upgrades', () => {
  it('have increasing costs; Seventh Slot costs about 3–4 winning runs', () => {
    for (const id of UPGRADE_IDS) {
      const c = UPGRADES[id].costs;
      for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
    }
    expect(UPGRADES.seventhSlot.costs[0]).toBeGreaterThanOrEqual(45);
    expect(UPGRADES.seventhSlot.costs[0]).toBeLessThanOrEqual(60);
    expect(MAX_UPGRADES).toEqual({ ignition: 3, reroll: 1, luck: 3, precharge: 3, seventhSlot: 1 });
  });

  it('purchase deducts RP and raises the level', () => {
    const s = purchaseUpgrade(rich(10), 'ignition');
    expect(s.upgrades.ignition).toBe(1);
    expect(s.rp).toBe(6);
    expect(nextUpgradeCost(s, 'ignition')).toBe(8);
  });

  it('cannot purchase without enough RP (returns the same save)', () => {
    const s = rich(3);
    expect(canPurchase(s, 'ignition')).toBe(false);
    expect(purchaseUpgrade(s, 'ignition')).toBe(s);
  });

  it('stops at the level cap', () => {
    let s = rich(1000);
    for (let i = 0; i < 10; i++) for (const id of UPGRADE_IDS) s = purchaseUpgrade(s, id);
    for (const id of UPGRADE_IDS) {
      expect(s.upgrades[id]).toBe(maxLevel(id));
      expect(nextUpgradeCost(s, id)).toBeNull();
      expect(canPurchase(s, id)).toBe(false);
    }
    const spent = UPGRADE_IDS.reduce((a, id) => a + UPGRADES[id].costs.reduce((x, y) => x + y, 0), 0);
    expect(s.rp).toBe(1000 - spent);
  });

  it('upgrades change the run config', () => {
    expect(runConfigFromUpgrades(defaultSave().upgrades)).toEqual({
      startingBase: 2,
      startingEnergy: 0,
      slotCount: 6,
      luckLevel: 0,
      rerolls: 0,
    });
    expect(runConfigFromUpgrades(MAX_UPGRADES)).toEqual({
      startingBase: 5,
      startingEnergy: 45,
      slotCount: 7,
      luckLevel: 3,
      rerolls: 1,
    });
  });

  it('marks tutorial hints once', () => {
    const s = markHintSeen(markHintSeen(defaultSave(), 'reactor'), 'reactor');
    expect(s.hintsSeen).toEqual(['reactor']);
  });
});

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('persistence', () => {
  it('round-trips a save under the versioned key', () => {
    const storage = memoryStorage();
    let save = purchaseUpgrade(rich(20), 'luck');
    save = markHintSeen(save, 'slots');
    expect(writeSave(save, storage)).toBe(true);
    expect(Object.keys(storage.data)).toEqual([SAVE_KEY]);
    expect(loadSave(storage)).toEqual(save);
  });

  it('returns defaults when nothing is saved or storage is unavailable', () => {
    expect(loadSave(memoryStorage())).toEqual(defaultSave());
    expect(loadSave(null)).toEqual(defaultSave());
    expect(writeSave(defaultSave(), null)).toBe(false);
  });

  it('falls back to defaults on corrupt JSON or wrong version', () => {
    expect(loadSave(memoryStorage({ [SAVE_KEY]: '{not json' }))).toEqual(defaultSave());
    expect(loadSave(memoryStorage({ [SAVE_KEY]: '42' }))).toEqual(defaultSave());
    expect(loadSave(memoryStorage({ [SAVE_KEY]: 'null' }))).toEqual(defaultSave());
    expect(loadSave(memoryStorage({ [SAVE_KEY]: JSON.stringify({ ...defaultSave(), version: 99, rp: 5 }) }))).toEqual(defaultSave());
  });

  it('sanitizes invalid fields individually', () => {
    const s = sanitizeSave({
      version: 1,
      rp: -5,
      upgrades: { ignition: 99, luck: 'x', precharge: 2.7, reroll: null },
      stats: { totalRuns: 3, victories: Infinity, highestCycle: NaN },
      hintsSeen: ['reactor', 7, null],
    });
    expect(s.rp).toBe(0);
    expect(s.upgrades).toEqual({ ignition: 3, reroll: 0, luck: 0, precharge: 2, seventhSlot: 0 });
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
