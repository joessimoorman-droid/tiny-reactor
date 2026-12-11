import { describe, expect, it } from 'vitest';
import { MODULES, type ModuleId, type Slots } from './modules';
import { generateOffer, isFlatFor, rarityWeights } from './offers';
import { NO_UPGRADES, MAX_UPGRADES, runConfigFromUpgrades } from './progression';
import { createRng } from './rng';
import { chooseOffer, finishCycle, skipOffer, startRun } from './run';

const empty6: Slots = Array(6).fill(null);
const full6: Slots = ['overclock', 'overclock', 'capacitor', 'echo', 'singularity', 'twin'];
const oneEmpty: Slots = ['overclock', 'overclock', 'capacitor', 'echo', 'singularity', null];

describe('rarity weights', () => {
  it('start at 80/18/2 and end at 45/40/15 by cycle 10, clamped beyond', () => {
    expect(rarityWeights(1, 0)).toEqual({ common: 80, rare: 18, legendary: 2 });
    const w10 = rarityWeights(10, 0);
    expect(w10.common).toBeCloseTo(45);
    expect(w10.rare).toBeCloseTo(40);
    expect(w10.legendary).toBeCloseTo(15);
    expect(rarityWeights(25, 0)).toEqual(w10);
  });

  it('Lucky Lattice moves weight from common to rare and legendary; always sums to 100', () => {
    for (let c = 1; c <= 12; c++)
      for (let l = 0; l <= 3; l++) {
        const w = rarityWeights(c, l);
        expect(w.common + w.rare + w.legendary).toBeCloseTo(100);
        expect(w.common).toBeGreaterThan(0);
      }
    expect(rarityWeights(1, 3).legendary).toBeGreaterThan(rarityWeights(1, 0).legendary);
    expect(rarityWeights(1, 3).rare).toBeGreaterThan(rarityWeights(1, 0).rare);
  });
});

describe('generateOffer', () => {
  it('always offers 3 distinct modules', () => {
    const rng = createRng(1);
    for (let i = 0; i < 2000; i++) {
      const offer = generateOffer(1 + (i % 12), i % 4, i % 2 ? empty6 : full6, rng);
      expect(offer).toHaveLength(3);
      expect(new Set(offer).size).toBe(3);
    }
  });

  it('always contains a flat-production module (fairness)', () => {
    const rng = createRng(2);
    for (const slots of [empty6, full6, oneEmpty]) {
      for (let i = 0; i < 3000; i++) {
        const offer = generateOffer(10, 3, slots, rng);
        expect(offer.some((id) => isFlatFor(id, slots))).toBe(true);
      }
    }
  });

  it('Recycler only counts as flat while a slot would stay empty', () => {
    expect(isFlatFor('recycler', empty6)).toBe(true);
    expect(isFlatFor('recycler', oneEmpty)).toBe(false);
    expect(isFlatFor('recycler', full6)).toBe(false);
    expect(isFlatFor('generator', full6)).toBe(true);
    expect(isFlatFor('overclock', empty6)).toBe(false);
  });

  it('is deterministic for a seed', () => {
    const a = generateOffer(5, 1, empty6, createRng(42));
    const b = generateOffer(5, 1, empty6, createRng(42));
    expect(a).toEqual(b);
  });

  it('shifts toward rarer modules in later cycles and with Lucky Lattice', () => {
    const share = (cycle: number, luck: number) => {
      const rng = createRng(7);
      const counts = { common: 0, rare: 0, legendary: 0 };
      for (let i = 0; i < 4000; i++) for (const id of generateOffer(cycle, luck, empty6, rng)) counts[MODULES[id].rarity]++;
      return counts;
    };
    const early = share(1, 0);
    const late = share(10, 0);
    const lucky = share(1, 3);
    expect(late.legendary).toBeGreaterThan(early.legendary * 3);
    expect(late.rare).toBeGreaterThan(early.rare * 1.5);
    expect(lucky.legendary).toBeGreaterThan(early.legendary * 2);
    expect(early.common).toBeGreaterThan(late.common);
  });

  it('every module can appear', () => {
    const rng = createRng(3);
    const seen = new Set<ModuleId>();
    for (let i = 0; i < 2000; i++) for (const id of generateOffer(10, 0, empty6, rng)) seen.add(id);
    expect(seen.size).toBe(14);
  });
});

describe('first offer fairness', () => {
  it('any pick (or a skip) from the first offer clears cycle 2', () => {
    for (const ups of [NO_UPGRADES, MAX_UPGRADES]) {
      for (let seed = 0; seed < 300; seed++) {
        const s = finishCycle(startRun(runConfigFromUpgrades(ups), seed));
        expect(s.phase).toBe('offer');
        const variants = [skipOffer(s), ...s.offer.map((_, i) => chooseOffer(s, i))];
        for (const v of variants) {
          const after = finishCycle(v);
          expect(after.history[1].success).toBe(true);
        }
      }
    }
  });
});
