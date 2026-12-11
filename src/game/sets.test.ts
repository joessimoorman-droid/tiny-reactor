import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS, core, type CoreId, type Slots } from './cores';
import { PERKS, PERK_IDS, generatePerkOffer } from './perks';
import { createRng } from './rng';
import { CATEGORIES, MASTERY_PER_LEVEL, NO_MASTERY, setBonusStatus, setValues } from './sets';

const slots = (...ids: CoreId[]): Slots => [...ids.map((id) => core(id)), ...Array(Math.max(0, 6 - ids.length)).fill(null)];
const status = (s: Slots, ...args: Parameters<typeof setBonusStatus> extends [unknown, ...infer R] ? R : never) =>
  Object.fromEntries(setBonusStatus(s, ...args).map((x) => [x.category, x]));

describe('category definitions', () => {
  it('five categories with tiers at 2, 4 and 6 and increasing values', () => {
    expect(CATEGORY_IDS).toHaveLength(5);
    for (const c of CATEGORY_IDS) {
      const d = CATEGORIES[c];
      expect(d.tiers.map((t) => t.count)).toEqual([2, 4, 6]);
      for (let i = 1; i < d.tiers.length; i++) expect(d.tiers[i].value).toBeGreaterThan(d.tiers[i - 1].value);
      expect(d.setName.length).toBeGreaterThan(0);
      expect(d.describe(d.tiers[0].value)).not.toMatch(/\d\s*=\s*[×x+]?\d/);
    }
  });
});

describe('setBonusStatus', () => {
  it('reports no bonus below 2 cores and the next tier to reach', () => {
    const st = status(slots('generator'));
    expect(st.fission).toMatchObject({ count: 1, activeTier: -1, value: 0, activeText: null });
    expect(st.fission.next).toEqual({ count: 2, text: CATEGORIES.fission.describe(CATEGORIES.fission.tiers[0].value) });
    expect(st.grid).toMatchObject({ count: 0, activeTier: -1 });
  });

  it('counts copies (not levels) and applies only the highest reached tier', () => {
    const two = status([core('generator', 6), core('generator'), null]);
    expect(two.fission).toMatchObject({ count: 2, activeTier: 0, value: CATEGORIES.fission.tiers[0].value });
    const four = status(slots('generator', 'generator', 'superconductor', 'converter', 'battery'));
    expect(four.fission).toMatchObject({ count: 4, activeTier: 1, value: CATEGORIES.fission.tiers[1].value });
    expect(four.fission.next?.count).toBe(6);
    const six = status(slots('capacitor', 'capacitor', 'echo', 'surge', 'flux', 'surge'));
    expect(six.pulse).toMatchObject({ count: 6, activeTier: 2, next: null });
  });

  it('mastery scales every tier value, including the next-tier preview', () => {
    const m = { ...NO_MASTERY, grid: 2 };
    const st = status(slots('battery', 'recycler'), [], m);
    expect(st.grid.value).toBeCloseTo(CATEGORIES.grid.tiers[0].value * (1 + 2 * MASTERY_PER_LEVEL));
    expect(st.grid.masteryLevel).toBe(2);
    expect(st.grid.next?.text).toBe(CATEGORIES.grid.describe(CATEGORIES.grid.tiers[1].value * (1 + 2 * MASTERY_PER_LEVEL)));
  });

  it('Cross-Linking adds one to every category with at least one core', () => {
    const st = status(slots('generator', 'critical', 'critical', 'critical'), ['crossLinking']);
    expect(st.fission).toMatchObject({ count: 1, effectiveCount: 2, activeTier: 0 });
    expect(st.exotic).toMatchObject({ count: 3, effectiveCount: 4, activeTier: 1 });
    expect(st.control).toMatchObject({ count: 0, effectiveCount: 0, activeTier: -1 });
  });

  it('setValues exposes the active values per category', () => {
    const v = setValues(slots('controlRods', 'overclock'));
    expect(v.control).toBe(CATEGORIES.control.tiers[0].value);
    expect(v.fission).toBe(0);
  });
});

describe('perks', () => {
  it('14 perks with names, plain descriptions and unique ids', () => {
    expect(PERK_IDS).toHaveLength(14);
    expect(new Set(PERK_IDS.map((p) => PERKS[p].name)).size).toBe(14);
    for (const p of PERK_IDS) {
      expect(PERKS[p].description.length).toBeGreaterThan(10);
      expect(PERKS[p].description).not.toMatch(/\d\s*=\s*[×x+]?\d/);
    }
  });

  it('generatePerkOffer draws distinct unowned perks from the unlocked pool', () => {
    const rng = createRng(5);
    for (let i = 0; i < 500; i++) {
      const o = generatePerkOffer(PERK_IDS, ['hotSpots', 'momentum'], 4, rng);
      expect(o).toHaveLength(4);
      expect(new Set(o).size).toBe(4);
      expect(o).not.toContain('hotSpots');
    }
    expect(generatePerkOffer(['hotSpots', 'momentum'], ['hotSpots'], 3, rng)).toEqual(['momentum']);
    expect(generatePerkOffer([], [], 3, rng)).toEqual([]);
  });
});
