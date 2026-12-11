import { describe, expect, it } from 'vitest';
import { CORES, CORE_IDS, LOCKED_CORE_IDS, core, type CoreId, type Slots } from './cores';
import { corePool, generateOffer, isFlatFor, rarityWeights } from './offers';
import { MAX_UPGRADES, NO_UPGRADES, purchaseUpgrade, defaultSave, runConfigFromUpgrades } from './progression';
import { createRng } from './rng';
import { chooseOffer, finishCycle, skipOffer, startRun } from './run';

const empty6: Slots = Array(6).fill(null);
const full6: Slots = (['overclock', 'overclock', 'capacitor', 'echo', 'singularity', 'twin'] as CoreId[]).map((id) => core(id));
const oneEmpty: Slots = [...full6.slice(0, 5), null];
const basePool = corePool([]);
const allPool = corePool(LOCKED_CORE_IDS);
const offer = (cycle: number, luck: number, slots: Slots, rng = createRng(1), pool = basePool, size = 3) =>
  generateOffer({ cycle, luckLevel: luck, slots, pool, size }, rng);

describe('rarity weights', () => {
  it('start at 80/18/2 and reach 45/40/15 by stage 16, clamped beyond', () => {
    expect(rarityWeights(1, 0)).toEqual({ common: 80, rare: 18, legendary: 2 });
    const w = rarityWeights(16, 0);
    expect(w.common).toBeCloseTo(45);
    expect(w.rare).toBeCloseTo(40);
    expect(w.legendary).toBeCloseTo(15);
    expect(rarityWeights(30, 0)).toEqual(w);
  });

  it('luck moves weight from common to rare and legendary; always sums to 100', () => {
    for (let c = 1; c <= 24; c++)
      for (let l = 0; l <= 5; l++) {
        const r = rarityWeights(c, l);
        expect(r.common + r.rare + r.legendary).toBeCloseTo(100);
        expect(r.common).toBeGreaterThan(0);
      }
    expect(rarityWeights(1, 3).legendary).toBeGreaterThan(rarityWeights(1, 0).legendary);
  });
});

describe('generateOffer', () => {
  it('offers distinct cores of the requested size', () => {
    const rng = createRng(1);
    for (let i = 0; i < 2000; i++) {
      const size = 3 + (i % 2);
      const o = offer(1 + (i % 20), i % 4, i % 2 ? empty6 : full6, rng, basePool, size);
      expect(o).toHaveLength(size);
      expect(new Set(o).size).toBe(size);
    }
  });

  it('always contains a flat-production core (fairness)', () => {
    const rng = createRng(2);
    for (const slots of [empty6, full6, oneEmpty])
      for (let i = 0; i < 3000; i++) expect(offer(16, 3, slots, rng).some((id) => isFlatFor(id, slots))).toBe(true);
  });

  it('Fuel Recycler only counts as flat while a slot would stay empty', () => {
    expect(isFlatFor('recycler', empty6)).toBe(true);
    expect(isFlatFor('recycler', oneEmpty)).toBe(false);
    expect(isFlatFor('generator', full6)).toBe(true);
    expect(isFlatFor('surge', full6)).toBe(true);
    expect(isFlatFor('overclock', empty6)).toBe(false);
  });

  it('is deterministic for a seed', () => {
    expect(offer(5, 1, empty6, createRng(42))).toEqual(offer(5, 1, empty6, createRng(42)));
  });

  it('shifts toward rarer cores in later stages and with luck', () => {
    const share = (cycle: number, luck: number) => {
      const rng = createRng(7);
      const counts = { common: 0, rare: 0, legendary: 0 };
      for (let i = 0; i < 4000; i++) for (const id of offer(cycle, luck, empty6, rng)) counts[CORES[id].rarity]++;
      return counts;
    };
    const early = share(1, 0);
    const late = share(16, 0);
    expect(late.legendary).toBeGreaterThan(early.legendary * 3);
    expect(share(1, 3).legendary).toBeGreaterThan(early.legendary * 2);
    expect(early.common).toBeGreaterThan(late.common);
  });

  it('locked cores never appear without research; every unlocked core can appear', () => {
    const rng = createRng(3);
    const seen = new Set<CoreId>();
    for (let i = 0; i < 4000; i++) for (const id of offer(16, 0, empty6, rng)) seen.add(id);
    for (const id of LOCKED_CORE_IDS) expect(seen.has(id)).toBe(false);
    expect(seen.size).toBe(CORE_IDS.length - LOCKED_CORE_IDS.length);
    const all = new Set<CoreId>();
    for (let i = 0; i < 4000; i++) for (const id of offer(16, 0, empty6, rng, allPool)) all.add(id);
    expect(all.size).toBe(CORE_IDS.length);
  });

  it('research core unlocks reach the run config and the offer pool', () => {
    let save = { ...defaultSave(), rp: 1000 };
    save = purchaseUpgrade(save, 'unlockThorium');
    const cfg = runConfigFromUpgrades(save.upgrades);
    expect(cfg.unlockedCores).toEqual(['thorium']);
    expect(corePool(cfg.unlockedCores)).toContain('thorium');
    expect(corePool(cfg.unlockedCores)).not.toContain('chain');
    expect(runConfigFromUpgrades(MAX_UPGRADES).unlockedCores.sort()).toEqual([...LOCKED_CORE_IDS].sort());
  });
});

describe('early fairness', () => {
  it('any pick (or a skip) from the first offer clears stage 2', () => {
    for (const ups of [NO_UPGRADES, MAX_UPGRADES]) {
      for (let seed = 0; seed < 200; seed++) {
        const s = finishCycle(startRun(runConfigFromUpgrades(ups), seed));
        expect(s.phase).toBe('offer');
        for (const v of [skipOffer(s), ...s.offer.map((_, i) => chooseOffer(s, i))]) expect(finishCycle(v).history[1].success).toBe(true);
      }
    }
  });

  it('taking the flat card of the first two offers always clears stage 3', () => {
    for (let seed = 0; seed < 300; seed++) {
      let s = finishCycle(startRun(runConfigFromUpgrades(NO_UPGRADES), seed));
      for (let k = 0; k < 2; k++) {
        const i = s.offer.findIndex((id) => isFlatFor(id, s.slots));
        s = finishCycle(chooseOffer(s, i));
      }
      expect(s.history[2].success).toBe(true);
    }
  });
});
