import { describe, expect, it } from 'vitest';
import {
  CATEGORY_IDS,
  CORES,
  CORE_IDS,
  LOCKED_CORE_IDS,
  MAX_CORE_LEVEL,
  core,
  coreValue,
  type CoreId,
  type InstalledCore,
  type Slots,
} from './cores';
import type { PerkId } from './perks';
import { analyzeBuild, computeBreakdown, resolveTick, safeNumber, type ProductionContext } from './production';
import type { Rng } from './rng';
import { CATEGORIES, MASTERY_PER_LEVEL, NO_MASTERY, type Mastery } from './sets';

const GRID2 = CATEGORIES.grid.tiers[0].value;
const FISSION2 = CATEGORIES.fission.tiers[0].value;
const CONTROL2 = CATEGORIES.control.tiers[0].value;
const PULSE2 = CATEGORIES.pulse.tiers[0].value;
const EXOTIC2 = CATEGORIES.exotic.tiers[0].value;
const TWIN = coreValue('twin', 1);
const RODS = coreValue('controlRods', 1);

const slots = (...cores: (CoreId | InstalledCore)[]): Slots => {
  const list: Slots = cores.map((c) => (typeof c === 'string' ? core(c) : c));
  while (list.length < 6) list.push(null);
  return list;
};
const ctx = (s: Slots, over: Partial<ProductionContext> = {}): ProductionContext => ({
  slots: s,
  startingBase: 2,
  t: 1,
  stage: 1,
  perks: [],
  mastery: NO_MASTERY,
  critStacks: 0,
  ...over,
});
const bd = (s: Slots, over: Partial<ProductionContext> = {}) => computeBreakdown(ctx(s, over));
const fixedRng = (value: number): Rng => ({ state: 0, next: () => value, int: (n) => Math.floor(value * n) });
const NO_CRIT = fixedRng(0.999);
const CRIT = fixedRng(0);
const amount = (s: Slots, over: Partial<ProductionContext> = {}, rng = NO_CRIT) => resolveTick(bd(s, over), rng).amount;

describe('core definitions', () => {
  it('has 24 cores in 5 categories, each with at least 4 cores', () => {
    expect(CORE_IDS).toHaveLength(24);
    for (const c of CATEGORY_IDS) expect(CORE_IDS.filter((id) => CORES[id].category === c).length).toBeGreaterThanOrEqual(4);
    expect(LOCKED_CORE_IDS.sort()).toEqual(['cavity', 'chain', 'smartGrid', 'thorium']);
  });

  it('keeps the 14 v1 ids', () => {
    for (const id of ['generator', 'superconductor', 'overclock', 'amplifier', 'capacitor', 'echo', 'battery', 'accelerator', 'recycler', 'resonator', 'twin', 'critical', 'converter', 'singularity'])
      expect(CORE_IDS).toContain(id);
  });

  it('every core has a name, description, level rule, stacking rule and a unique icon', () => {
    expect(new Set(CORE_IDS.map((id) => CORES[id].icon)).size).toBe(CORE_IDS.length);
    expect(new Set(CORE_IDS.map((id) => CORES[id].name)).size).toBe(CORE_IDS.length);
    for (const id of CORE_IDS) {
      const m = CORES[id];
      expect(m.name.length).toBeGreaterThan(0);
      expect(m.description.length).toBeGreaterThan(0);
      expect(m.tooltip).toContain('Each upgrade level:');
      expect(m.tooltip).toMatch(/cop(y|ies)/i);
      expect(m.effect(1)).toBe(m.description);
      expect(m.effect(MAX_CORE_LEVEL)).not.toBe(m.description);
    }
  });

  it('text never contains worked examples like "2 = ×4"', () => {
    for (const id of CORE_IDS) {
      const m = CORES[id];
      expect(m.tooltip).not.toMatch(/\d\s*=\s*[×x+]?\d/);
      expect(m.description).not.toMatch(/\d\s*=\s*[×x+]?\d/);
    }
  });

  it('coreValue scales linearly per level and clamps to 1..6', () => {
    expect(coreValue('generator', 1)).toBe(2);
    expect(coreValue('generator', 3)).toBe(2 + 2 * CORES.generator.perLevel);
    expect(coreValue('generator', 99)).toBe(coreValue('generator', 6));
    expect(coreValue('generator', 0)).toBe(2);
    expect(coreValue('generator', NaN)).toBe(2);
  });
});

describe('step 1: base', () => {
  it('reactor base, Fuel Rod and Enriched Rod scale with level', () => {
    expect(bd(slots()).rate).toBe(2);
    expect(bd(slots(), { startingBase: 5 }).rate).toBe(5);
    expect(bd(slots('generator')).base).toBe(4);
    expect(bd(slots(core('generator', 3))).base).toBe(2 + coreValue('generator', 3));
    // Two Fission cores also activate the Fission set (+60% on Fission base).
    expect(bd(slots('superconductor', 'superconductor')).base).toBeCloseTo(2 + 8 * (1 + FISSION2));
  });

  it('Breeder Rod grows per elapsed second', () => {
    expect(bd(slots('converter'), { t: 1 }).base).toBe(2);
    expect(bd(slots('converter'), { t: 3 }).base).toBeCloseTo(2 + 0.2 * 2);
    expect(bd(slots(core('converter', 2)), { t: 11 }).base).toBeCloseTo(2 + coreValue('converter', 2) * 10);
  });

  it('Thorium Reserve scales with the stage number', () => {
    expect(bd(slots('thorium'), { stage: 1 }).base).toBeCloseTo(2.5);
    expect(bd(slots('thorium'), { stage: 10 }).base).toBeCloseTo(2 + 5);
  });

  it('Surge Tank counts every Pulse core, itself included', () => {
    const v = coreValue('surge', 1);
    expect(bd(slots('surge')).base).toBeCloseTo(2 + v);
    expect(bd(slots('surge', 'capacitor', 'echo')).base).toBeCloseTo(2 + 3 * v);
    expect(bd(slots('surge', 'surge')).base).toBeCloseTo(2 + 2 * v * 2);
  });

  it('Fuel Recycler counts empty slots (each copy again), including extra slots', () => {
    expect(bd(slots('recycler')).base).toBe(2 + 4 * 5);
    expect(bd(slots('recycler', 'recycler')).base).toBe(2 + 2 * 4 * 4);
    expect(bd([...slots('recycler'), null]).base).toBe(2 + 4 * 6);
    expect(bd(slots(core('recycler', 2))).base).toBe(2 + coreValue('recycler', 2) * 5);
  });

  it('Substation counts the levels of all installed cores', () => {
    const v = coreValue('substation', 1);
    expect(bd(slots('substation')).base).toBeCloseTo(2 + v);
    expect(bd(slots('substation', core('battery', 4))).base).toBeCloseTo(2 + v * 5);
  });

  it('Battery Bank and Control cores do not add base', () => {
    expect(bd(slots('battery')).rate).toBe(2);
    expect(bd(slots('controlRods')).base).toBe(2);
  });
});

describe('step 2: additive bucket', () => {
  it('Control Rods: flat +%', () => {
    expect(bd(slots('controlRods')).additiveTotal).toBeCloseTo(0.35);
    expect(bd(slots(core('controlRods', 3))).additiveTotal).toBeCloseTo(coreValue('controlRods', 3));
  });

  it('Neutron Reflector: per Fuel Rod copy, nothing without Fuel Rods', () => {
    expect(bd(slots('amplifier')).additiveTotal).toBe(0);
    expect(bd(slots('amplifier', 'generator', core('generator', 4))).additiveTotal).toBeCloseTo(1.2);
    expect(bd(slots('amplifier', 'generator')).rate).toBeCloseTo(4 * 1.6);
  });

  it('Heat Exchanger: per elapsed second', () => {
    expect(bd(slots('accelerator'), { t: 1 }).additiveTotal).toBe(0);
    expect(bd(slots('accelerator'), { t: 11 }).additiveTotal).toBeCloseTo(0.6);
  });

  it('Resonator: per installed core', () => {
    expect(bd(slots('resonator')).additiveTotal).toBeCloseTo(0.15);
    expect(bd(slots('resonator', 'generator', 'critical')).additiveTotal).toBeCloseTo(0.45);
  });

  it('Smart Grid: per distinct category installed', () => {
    expect(bd(slots('smartGrid')).additiveTotal).toBeCloseTo(0.2);
    expect(bd(slots('smartGrid', 'generator', 'generator', 'critical')).additiveTotal).toBeCloseTo(0.6);
  });

  it('Flux Pump: per pulse second already passed this stage', () => {
    expect(bd(slots('flux'), { t: 5 }).additiveTotal).toBe(0);
    expect(bd(slots('flux'), { t: 6 }).additiveTotal).toBeCloseTo(0.15);
    expect(bd(slots('flux'), { t: 20 }).additiveTotal).toBeCloseTo(0.45);
  });

  it('Chain Reaction: per crit already rolled this stage', () => {
    expect(bd(slots('chain')).additiveTotal).toBe(0);
    expect(bd(slots('chain'), { critStacks: 4 }).additiveTotal).toBeCloseTo(0.4);
  });

  it('bonuses are summed, not multiplied', () => {
    const b = bd(slots('amplifier', 'generator', 'resonator'));
    expect(b.additiveTotal).toBeCloseTo(0.6 + 0.45);
    expect(b.rate).toBeCloseTo(4 * (1 + 0.6 + 0.45));
  });
});

describe('step 3 and 6: multipliers', () => {
  it('Turbine multiplies per copy and grows per level', () => {
    expect(bd(slots('overclock')).rate).toBeCloseTo(3);
    expect(bd(slots('overclock', 'overclock')).rate).toBeCloseTo(2 * 2.25 * (1 + CONTROL2)); // + Control set
    expect(bd(slots(core('overclock', 3))).rate).toBeCloseTo(2 * coreValue('overclock', 3));
  });

  it('Twin Core: nothing alone; copies compound using each copy\'s level', () => {
    expect(bd(slots('twin')).rate).toBe(2);
    expect(bd(slots(core('twin', 6))).rate).toBe(2);
    // Two or three Grid cores also activate the Grid set (+10% per installed core).
    expect(bd(slots('twin', 'twin')).rate).toBeCloseTo(2 * (1 + 2 * GRID2) * (1 + TWIN) ** 2);
    expect(bd(slots('twin', 'twin', 'twin')).rate).toBeCloseTo(2 * (1 + 3 * GRID2) * (1 + 2 * TWIN) ** 3);
    const k2 = coreValue('twin', 2);
    expect(bd(slots('twin', core('twin', 2))).multiplierParts[0].value).toBeCloseTo((1 + TWIN) * (1 + k2));
  });

  it('Singularity is applied last and included in the displayed rate', () => {
    expect(bd(slots('singularity')).rate).toBe(4);
    expect(bd(slots('singularity', 'singularity')).preEvents).toBe(2);
    expect(bd(slots('singularity', core('singularity', 2))).rate).toBeCloseTo(2 * 2 * coreValue('singularity', 2));
  });
});

describe('steps 4–5: tick events', () => {
  it('pulse seconds are every 5th second; Capacitor Bank adds up into one bonus', () => {
    const one = slots('capacitor');
    expect([1, 4, 5, 6, 10, 20].map((t) => amount(one, { t }))).toEqual([2, 2, 8, 2, 8, 8]);
    expect(amount(slots('capacitor', core('capacitor', 2)), { t: 5 })).toBeCloseTo(2 * (1 + 3 + coreValue('capacitor', 2)) * (1 + PULSE2));
    expect(resolveTick(bd(one, { t: 5 }), NO_CRIT).pulse).toBe(true);
    expect(resolveTick(bd(one, { t: 4 }), NO_CRIT).pulse).toBe(false);
  });

  it('Resonant Cavity moves pulses to every 4th second and multiplies them', () => {
    const s = slots('cavity', 'capacitor');
    const b8 = bd(s, { t: 8 });
    expect(b8.pulseEvery).toBe(4);
    expect(b8.isPulse).toBe(true);
    expect(bd(s, { t: 5 }).isPulse).toBe(false);
    // ×4 Capacitor Bank, ×1.3 cavity, Pulse set (two Pulse cores).
    expect(amount(s, { t: 8 })).toBeCloseTo(2 * 4 * 1.3 * (1 + PULSE2));
    expect(amount(slots('cavity', 'controlRods'), { t: 4 })).toBeCloseTo(2 * (1 + RODS) * 1.3);
  });

  it('Echo Chamber repeats pulse seconds by its level value', () => {
    expect(amount(slots('echo'), { t: 4 })).toBe(2);
    expect(amount(slots('echo'), { t: 5 })).toBe(4);
    expect(amount(slots('echo', core('echo', 3)), { t: 10 })).toBeCloseTo(2 * (1 + PULSE2) * (1 + 1 + coreValue('echo', 3)));
  });

  it('Critical Core: one roll; chances combine per copy and level; crit ×3', () => {
    expect(bd(slots('critical')).critChance).toBeCloseTo(0.2);
    expect(bd(slots('critical', 'generator', 'critical')).critChance).toBeCloseTo(0.36 + EXOTIC2); // + Exotic set
    expect(bd(slots(core('critical', 3))).critChance).toBeCloseTo(coreValue('critical', 3));
    expect(amount(slots('critical'), {}, CRIT)).toBe(6);
    expect(amount(slots('critical'), {}, fixedRng(0.25))).toBe(2);
  });

  it('Cherenkov Lens raises crit multiplier and adds a little chance', () => {
    const b = bd(slots('lens', 'critical'));
    expect(b.critMult).toBeCloseTo(3 + 1.5 + EXOTIC2 * 10); // + Exotic set
    expect(b.critChance).toBeCloseTo(0.2 + 0.05 + EXOTIC2);
    expect(bd(slots(core('lens', 3))).critMult).toBeCloseTo(3 + coreValue('lens', 3));
  });

  it('Uncertainty Coil rolls ×1..×(1 + range) per copy', () => {
    expect(amount(slots('coil'), {}, fixedRng(0))).toBe(2);
    expect(amount(slots('coil'), {}, fixedRng(0.5))).toBeCloseTo(2 * 1.25);
    expect(amount(slots('coil', 'coil'), {}, fixedRng(0.5))).toBeCloseTo(2 * 1.25 * 1.25);
  });

  it('never rolls the RNG without crit chance or coils', () => {
    let calls = 0;
    const rng: Rng = { state: 0, next: () => (calls++, 0), int: () => 0 };
    resolveTick(bd(slots('generator', 'capacitor', 'echo'), { t: 5 }), rng);
    expect(calls).toBe(0);
  });

  it('pulse × crit × coil × echo × Singularity stack multiplicatively in order', () => {
    const s = slots('capacitor', 'echo', 'critical', 'singularity');
    // Pulse set and Exotic set crit multiplier (two cores each).
    expect(amount(s, { t: 5 }, CRIT)).toBeCloseTo(2 * 4 * (1 + PULSE2) * (3 + EXOTIC2 * 10) * 2 * 2);
    expect(amount(s, { t: 6 }, CRIT)).toBeCloseTo(2 * (3 + EXOTIC2 * 10) * 2);
  });
});

describe('category set bonuses in production', () => {
  it('Fission set: +% to Fission cores\' base only', () => {
    const b = bd(slots('generator', 'superconductor', 'recycler'));
    const set = b.baseParts.find((p) => p.kind === 'set');
    expect(set?.source).toBe('fission');
    expect(set?.value).toBeCloseTo((2 + 4) * FISSION2);
    expect(bd(slots('generator')).baseParts.some((p) => p.kind === 'set')).toBe(false);
  });

  it('Control set: steady multiplier', () => {
    expect(bd(slots('controlRods', 'controlRods')).rate).toBeCloseTo(2 * (1 + 2 * RODS) * (1 + CONTROL2));
  });

  it('Pulse set: multiplies pulse seconds only', () => {
    const s = slots('capacitor', 'surge');
    const base = 2 + coreValue('surge', 1) * 2;
    expect(amount(s, { t: 5 })).toBeCloseTo(base * 4 * (1 + PULSE2));
    expect(amount(s, { t: 4 })).toBeCloseTo(base);
  });

  it('Grid set: +% per installed core', () => {
    const b = bd(slots('battery', 'battery', 'generator'));
    expect(b.additiveParts.find((p) => p.kind === 'set')?.value).toBeCloseTo(GRID2 * 3);
  });

  it('Exotic set: crit chance and multiplier, even without a Critical Core', () => {
    const b = bd(slots('coil', 'coil'));
    expect(b.critChance).toBeCloseTo(EXOTIC2);
    expect(b.critMult).toBeCloseTo(3 + EXOTIC2 * 10);
  });

  it('research mastery scales set values', () => {
    const m: Mastery = { ...NO_MASTERY, control: 2 };
    expect(computeBreakdown({ ...ctx(slots('controlRods', 'controlRods')), mastery: m }).rate).toBeCloseTo(
      2 * (1 + 2 * RODS) * (1 + CONTROL2 * (1 + 2 * MASTERY_PER_LEVEL)),
    );
  });
});

describe('perks in production', () => {
  const withPerks = (s: Slots, perks: PerkId[], over: Partial<ProductionContext> = {}) => bd(s, { perks, ...over });

  it('Refined Fuel: +30% of all base', () => {
    expect(withPerks(slots('generator'), ['refinedFuel']).base).toBeCloseTo(4 * 1.3);
  });
  it('Momentum and Minimalism go into the additive bucket', () => {
    expect(withPerks(slots(), ['momentum'], { t: 11 }).additiveTotal).toBeCloseTo(0.3);
    expect(withPerks(slots('generator'), ['minimalism']).additiveTotal).toBeCloseTo(0.75);
  });
  it('Harmonics multiplies pulse seconds; Overpressure every 10th second', () => {
    expect(resolveTick(withPerks(slots(), ['harmonics'], { t: 5 }), NO_CRIT).amount).toBeCloseTo(3);
    expect(resolveTick(withPerks(slots(), ['harmonics'], { t: 4 }), NO_CRIT).amount).toBe(2);
    expect(resolveTick(withPerks(slots(), ['overpressure'], { t: 10 }), NO_CRIT).amount).toBe(6);
    expect(resolveTick(withPerks(slots(), ['overpressure'], { t: 5 }), NO_CRIT).amount).toBe(2);
  });
  it('Hot Spots adds crit chance and multiplier', () => {
    const b = withPerks(slots(), ['hotSpots']);
    expect(b.critChance).toBeCloseTo(0.1);
    expect(b.critMult).toBe(4);
  });
  it('Cross-Linking counts one extra core per present category', () => {
    expect(bd(slots('controlRods')).rate).toBeCloseTo(2 * (1 + RODS));
    expect(withPerks(slots('controlRods'), ['crossLinking']).rate).toBeCloseTo(2 * (1 + RODS) * (1 + CONTROL2));
  });
});

describe('full calculation order', () => {
  it('base → additive → steady multipliers → pulse → crit → coil → echo → singularity', () => {
    const s: Slots = [core('generator'), core('amplifier'), core('resonator'), core('overclock'), core('capacitor'), core('echo')];
    const b = bd(s, { t: 10 });
    const base = 4;
    const add = 0.6 + 0.15 * 6;
    expect(b.base).toBeCloseTo(base);
    expect(b.additiveTotal).toBeCloseTo(add);
    // Two Control cores (steady) and two Pulse cores (on pulse seconds).
    expect(b.preEvents).toBeCloseTo(base * (1 + add) * 1.5 * (1 + CONTROL2));
    expect(resolveTick(b, NO_CRIT).amount).toBeCloseTo(base * (1 + add) * 1.5 * (1 + CONTROL2) * 4 * (1 + PULSE2) * 2);
    expect(b.multiplierParts.map((p) => p.source)).toEqual(['overclock', 'control']);
    expect(b.eventParts.map((p) => p.source)).toEqual(['capacitor', 'pulse', 'echo']);
  });

  it('analyzeBuild can be reused across seconds with identical results', () => {
    const s = slots('converter', 'capacitor', 'accelerator', 'critical', 'twin', 'twin');
    const build = analyzeBuild(s, [], NO_MASTERY);
    for (let t = 1; t <= 20; t++) expect(computeBreakdown(ctx(s, { t }), build)).toEqual(bd(s, { t }));
  });

  it('stays finite with absurd builds', () => {
    const s: Slots = Array(6).fill(core('singularity', 6));
    const huge = bd(s, { startingBase: Number.MAX_VALUE / 2 });
    expect(Number.isFinite(huge.rate)).toBe(true);
    expect(Number.isFinite(resolveTick(huge, CRIT).amount)).toBe(true);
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
