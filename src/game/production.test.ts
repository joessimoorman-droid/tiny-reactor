import { describe, expect, it } from 'vitest';
import { MODULES, MODULE_IDS, type ModuleId, type Slots } from './modules';
import { computeBreakdown, projectCycle, resolveTick, safeNumber, TICKS_PER_CYCLE } from './production';
import type { Rng } from './rng';

const slots = (...ids: ModuleId[]): Slots => [...ids, ...Array(Math.max(0, 6 - ids.length)).fill(null)];
const bd = (s: Slots, t = 1, converterBonus = 0, startingBase = 2) => computeBreakdown({ slots: s, startingBase, converterBonus, t });
const fixedRng = (value: number): Rng => ({ state: 0, next: () => value, int: (n) => Math.floor(value * n) });
const NO_CRIT = fixedRng(0.999);
const CRIT = fixedRng(0);
const amount = (s: Slots, t: number, rng = NO_CRIT, converterBonus = 0) => resolveTick(bd(s, t, converterBonus), rng).amount;

describe('module definitions', () => {
  it('has the 14 modules with the designed rarities', () => {
    expect(MODULE_IDS).toHaveLength(14);
    const byRarity = (r: string) => MODULE_IDS.filter((id) => MODULES[id].rarity === r).sort();
    expect(byRarity('common')).toEqual(['battery', 'converter', 'generator', 'recycler', 'superconductor']);
    expect(byRarity('legendary')).toEqual(['echo', 'singularity']);
    expect(byRarity('rare')).toHaveLength(7);
  });

  it('every module has a name, description, stacking tooltip and unique icon', () => {
    const icons = new Set(MODULE_IDS.map((id) => MODULES[id].icon));
    expect(icons.size).toBe(14);
    for (const id of MODULE_IDS) {
      const m = MODULES[id];
      expect(m.name.length).toBeGreaterThan(0);
      expect(m.description.length).toBeGreaterThan(0);
      expect(m.tooltip).toMatch(/cop(y|ies)|Twin Cores/i);
    }
  });

  it('tooltips state the actual numbers', () => {
    expect(MODULES.overclock.tooltip).toContain('×2.25');
    expect(MODULES.twin.tooltip).toContain('2 = ×1.96');
    expect(MODULES.capacitor.tooltip).toContain('1 = ×5, 2 = ×9');
    expect(MODULES.critical.tooltip).toContain('1 = 20%, 2 = 36%');
  });
});

describe('base production (step 1)', () => {
  it('is 2 with no modules, and includes the permanent bonus', () => {
    expect(bd(slots()).rate).toBe(2);
    expect(bd(slots(), 1, 0, 5).rate).toBe(5);
  });

  it('Generator +2 and Superconductor +4 per copy', () => {
    expect(bd(slots('generator')).base).toBe(4);
    expect(bd(slots('generator', 'generator', 'generator')).base).toBe(8);
    expect(bd(slots('superconductor', 'superconductor')).base).toBe(10);
  });

  it('Recycler +4 per empty slot, every copy counts all empty slots', () => {
    expect(bd(slots('recycler')).base).toBe(2 + 4 * 5);
    expect(bd(slots('recycler', 'recycler')).base).toBe(2 + 2 * 4 * 4);
    expect(bd(['recycler', 'generator', 'generator', 'generator', 'generator', 'generator']).base).toBe(12);
    // A 7th slot counts as an empty slot too.
    expect(bd([...slots('recycler'), null]).base).toBe(2 + 4 * 6);
  });

  it('Converter bonus is part of base and shown as a base part', () => {
    const b = bd(slots('converter'), 3, 0.4);
    expect(b.base).toBeCloseTo(2.4);
    expect(b.baseParts.map((p) => p.source)).toEqual(['core', 'converter']);
  });

  it('Battery does not affect production', () => {
    expect(bd(slots('battery', 'battery')).rate).toBe(2);
  });
});

describe('additive bucket (step 2)', () => {
  it('Amplifier: +60% per Generator per Amplifier, nothing without Generators', () => {
    expect(bd(slots('amplifier')).additiveTotal).toBe(0);
    expect(bd(slots('amplifier', 'generator', 'generator')).additiveTotal).toBeCloseTo(1.2);
    expect(bd(slots('amplifier', 'amplifier', 'generator', 'generator')).additiveTotal).toBeCloseTo(2.4);
    expect(bd(slots('amplifier', 'generator')).rate).toBeCloseTo(4 * 1.6);
  });

  it('Resonator: +15% per installed module (itself included) per Resonator', () => {
    expect(bd(slots('resonator')).additiveTotal).toBeCloseTo(0.15);
    expect(bd(slots('resonator', 'generator', 'battery')).additiveTotal).toBeCloseTo(0.45);
    expect(bd(slots('resonator', 'resonator', 'generator', 'battery', 'battery', 'battery')).additiveTotal).toBeCloseTo(1.8);
  });

  it('Accelerator: +6% per elapsed second per Accelerator', () => {
    expect(bd(slots('accelerator'), 1).additiveTotal).toBe(0);
    expect(bd(slots('accelerator'), 11).additiveTotal).toBeCloseTo(0.6);
    expect(bd(slots('accelerator', 'accelerator'), 20).additiveTotal).toBeCloseTo(2.28);
  });

  it('bonuses are summed, not multiplied', () => {
    const b = bd(slots('amplifier', 'generator', 'resonator'), 1);
    expect(b.additiveTotal).toBeCloseTo(0.6 + 0.45);
    expect(b.rate).toBeCloseTo(4 * (1 + 0.6 + 0.45));
  });
});

describe('multipliers (step 3 and 6)', () => {
  it('Overclock ×1.5 per copy, multiplicative', () => {
    expect(bd(slots('overclock')).rate).toBeCloseTo(3);
    expect(bd(slots('overclock', 'overclock', 'overclock')).rate).toBeCloseTo(2 * 3.375);
  });

  it('Twin Core: each copy ×(1 + 0.4 per other copy); alone it does nothing', () => {
    expect(bd(slots('twin')).rate).toBe(2);
    expect(bd(slots('twin', 'twin')).rate).toBeCloseTo(2 * 1.4 ** 2);
    expect(bd(slots('twin', 'twin', 'twin')).rate).toBeCloseTo(2 * 1.8 ** 3);
    expect(bd(slots('twin', 'twin', 'twin', 'twin')).rate).toBeCloseTo(2 * 2.2 ** 4);
  });

  it('Singularity ×2 per copy and is included in displayed rate', () => {
    expect(bd(slots('singularity')).rate).toBe(4);
    expect(bd(slots('singularity', 'singularity')).preEvents).toBe(2);
    expect(bd(slots('singularity', 'singularity')).rate).toBe(8);
  });
});

describe('tick events (steps 4–5)', () => {
  it('Capacitor multiplies every 5th tick by (1 + 4 × copies)', () => {
    const one = slots('capacitor');
    expect([1, 4, 5, 6, 10, 15, 20].map((t) => amount(one, t))).toEqual([2, 2, 10, 2, 10, 10, 10]);
    expect(amount(slots('capacitor', 'capacitor'), 5)).toBe(18);
    expect(resolveTick(bd(one, 5), NO_CRIT).capacitor).toBe(true);
    expect(resolveTick(bd(one, 4), NO_CRIT).capacitor).toBe(false);
  });

  it('Critical Core: one roll, chance 1 − 0.8^n, crit is ×3', () => {
    expect(bd(slots('critical')).critChance).toBeCloseTo(0.2);
    expect(bd(slots('critical', 'critical', 'critical')).critChance).toBeCloseTo(1 - 0.512);
    expect(amount(slots('critical'), 1, CRIT)).toBe(6);
    expect(amount(slots('critical', 'critical'), 1, CRIT)).toBe(6);
    expect(amount(slots('critical'), 1, fixedRng(0.25))).toBe(2);
    expect(amount(slots('critical', 'critical'), 1, fixedRng(0.25))).toBe(6);
  });

  it('never rolls the RNG without a Critical Core', () => {
    let calls = 0;
    const rng: Rng = { state: 0, next: () => (calls++, 0), int: () => 0 };
    resolveTick(bd(slots('generator'), 1), rng);
    expect(calls).toBe(0);
  });

  it('Echo Core repeats every 5th tick once per copy', () => {
    expect(amount(slots('echo'), 4)).toBe(2);
    expect(amount(slots('echo'), 5)).toBe(4);
    expect(amount(slots('echo', 'echo'), 10)).toBe(6);
    expect(resolveTick(bd(slots('echo', 'echo'), 10), NO_CRIT).echo).toBe(2);
  });

  it('Capacitor × Echo × crit × Singularity stack multiplicatively in order', () => {
    const s = slots('capacitor', 'echo', 'critical', 'singularity');
    // 2 base × 5 capacitor × 3 crit × 2 echo × 2 singularity
    expect(amount(s, 5, CRIT)).toBe(120);
    expect(amount(s, 6, CRIT)).toBe(12);
  });
});

describe('full calculation order', () => {
  it('base → additive → overclock & twin → capacitor → crit → echo → singularity', () => {
    const s: Slots = ['generator', 'amplifier', 'resonator', 'overclock', 'capacitor', 'echo'];
    const t = 10;
    const b = bd(s, t);
    const base = 2 + 2;
    const add = 0.6 + 0.15 * 6;
    expect(b.base).toBeCloseTo(base);
    expect(b.additiveTotal).toBeCloseTo(add);
    expect(b.preEvents).toBeCloseTo(base * (1 + add) * 1.5);
    expect(resolveTick(b, NO_CRIT).amount).toBeCloseTo(base * (1 + add) * 1.5 * 5 * 2);
    expect(b.multiplierParts.map((p) => p.source)).toEqual(['overclock']);
    expect(b.additiveParts.map((p) => p.source)).toEqual(['amplifier', 'resonator']);
  });
});

describe('projectCycle', () => {
  it('matches the sum of 20 actual ticks for a deterministic build', () => {
    const s = slots('converter', 'capacitor', 'accelerator', 'echo', 'battery');
    let sum = 30;
    let conv = 0;
    for (let t = 1; t <= TICKS_PER_CYCLE; t++) {
      sum += amount(s, t, NO_CRIT, conv);
      conv += 0.2;
    }
    expect(projectCycle(s, { startingBase: 2, startingEnergy: 0 })).toBeCloseTo(sum);
  });

  it('uses expected crit value and starting energy', () => {
    expect(projectCycle(slots('critical'), { startingBase: 2, startingEnergy: 15 })).toBeCloseTo(15 + 40 * 1.4);
  });
});

describe('safeNumber', () => {
  it('clamps NaN, negatives and Infinity', () => {
    expect(safeNumber(NaN)).toBe(0);
    expect(safeNumber(-1)).toBe(0);
    expect(safeNumber(Infinity)).toBe(Number.MAX_VALUE);
    expect(safeNumber(5)).toBe(5);
  });
});
