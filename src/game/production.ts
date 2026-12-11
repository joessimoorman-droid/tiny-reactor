/**
 * Production calculation, in the fixed order documented in DESIGN.md ("Production per second"):
 * 1 base (+ Fission set, Refined Fuel) → 2 additive % bucket → 3 steady multipliers
 * → 4 tick events (pulse, Overpressure, crit, Uncertainty Coil) → 5 Echo → 6 Singularity.
 */
import {
  CORES,
  RULES,
  clampLevel,
  coreValue,
  countCategories,
  countCores,
  emptySlotCount,
  type Category,
  type CoreCounts,
  type CoreId,
  type Slots,
} from './cores';
import { PERK_RULES, type PerkId } from './perks';
import type { Rng } from './rng';
import { EXOTIC_CRIT_MULT_PER_VALUE, NO_MASTERY, setValues, type Mastery, type SetValues } from './sets';

export const TICKS_PER_CYCLE = 20;

/** Clamp to a finite, non-negative double (endless mode can grow without bound). */
export function safeNumber(x: number): number {
  if (Number.isNaN(x) || x < 0) return 0;
  return Math.min(x, Number.MAX_VALUE);
}

export interface Part {
  kind: 'reactor' | 'core' | 'set' | 'perk';
  /** Core id, category id (kind 'set'), perk id (kind 'perk') or 'reactor'. */
  source: string;
  label: string;
  /** Base parts: energy/s. Additive parts: fraction (0.25 = +25%). Multipliers / events: factor. */
  value: number;
}

export interface ProductionContext {
  slots: Slots;
  /** Reactor base production without cores (2 + Ignition). */
  startingBase: number;
  /** Second within the stage, 1..20. */
  t: number;
  /** Stage (cycle) number being played. */
  stage: number;
  perks: readonly PerkId[];
  mastery: Mastery;
  /** Crits already rolled this stage (Chain Reaction). */
  critStacks: number;
}

/** Everything about a build that does not depend on the second. Cache it across a stage. */
export interface BuildInfo {
  counts: CoreCounts;
  /** Sum of `coreValue` over all copies of each core. */
  sums: Record<CoreId, number>;
  empty: number;
  installed: number;
  totalLevels: number;
  categories: Record<Category, number>;
  distinctCategories: number;
  sets: SetValues;
  pulseEvery: number;
  perks: ReadonlySet<PerkId>;
  /** Steady multipliers (step 3) and Singularity (step 6). */
  turbineMult: number;
  twinMult: number;
  singularityMult: number;
  /** Per-copy upper range of each Uncertainty Coil (factor rolls in [1, 1 + range]). */
  coilRanges: number[];
  critChance: number;
  critMult: number;
}

export function analyzeBuild(slots: Slots, perks: readonly PerkId[] = [], mastery: Mastery = NO_MASTERY): BuildInfo {
  const counts = countCores(slots);
  const sums = Object.fromEntries(Object.keys(counts).map((id) => [id, 0])) as Record<CoreId, number>;
  let totalLevels = 0;
  let turbineMult = 1;
  let singularityMult = 1;
  let noCrit = 1;
  const twinKs: number[] = [];
  const coilRanges: number[] = [];
  for (const s of slots) {
    if (!s) continue;
    const v = coreValue(s.id, s.level);
    sums[s.id] += v;
    totalLevels += clampLevel(s.level);
    if (s.id === 'overclock') turbineMult *= v;
    else if (s.id === 'singularity') singularityMult *= v;
    else if (s.id === 'twin') twinKs.push(v);
    else if (s.id === 'coil') coilRanges.push(v);
    else if (s.id === 'critical') noCrit *= 1 - Math.min(RULES.maxCoreCritChance, v);
  }
  const twins = twinKs.length;
  const twinMult = twins > 1 ? twinKs.reduce((a, k) => a * (1 + k * (twins - 1)), 1) : 1;
  const categories = countCategories(slots);
  const sets = setValues(slots, perks, mastery);
  const perkSet = new Set(perks);
  let critChance = 1 - noCrit + RULES.lensCritChance * counts.lens + sets.exotic;
  let critMult = RULES.critMult + sums.lens + sets.exotic * EXOTIC_CRIT_MULT_PER_VALUE;
  if (perkSet.has('hotSpots')) {
    critChance += PERK_RULES.hotSpotsChance;
    critMult += PERK_RULES.hotSpotsMult;
  }
  critChance = Math.min(1, Math.max(0, critChance));
  return {
    counts,
    sums,
    empty: emptySlotCount(slots),
    installed: slots.length - emptySlotCount(slots),
    totalLevels,
    categories,
    distinctCategories: Object.values(categories).filter((c) => c > 0).length,
    sets,
    pulseEvery: counts.cavity > 0 ? RULES.cavityPulseEvery : RULES.pulseEvery,
    perks: perkSet,
    turbineMult,
    twinMult,
    singularityMult,
    coilRanges,
    critChance,
    critMult,
  };
}

export interface ProductionBreakdown {
  /** Step 1 parts (energy/s); their sum is `base`. */
  baseParts: Part[];
  base: number;
  /** Step 2 parts as fractions; applied as ×(1 + additiveTotal). */
  additiveParts: Part[];
  additiveTotal: number;
  /** Steady multipliers (step 3) and Singularity (step 6, source 'singularity') as factors. */
  multiplierParts: Part[];
  /** Steps 1–3: amount before tick events and Singularity. */
  preEvents: number;
  /** Displayed energy/sec: steps 1–3 × Singularity (the steady rate without tick events). */
  rate: number;
  /** Pulse rhythm (5, or 4 with a Resonant Cavity) and whether this second is a pulse second. */
  pulseEvery: number;
  isPulse: boolean;
  /** Combined pulse factor this second (1 when not a pulse second). */
  pulseMult: number;
  /** Overpressure factor this second (1 when it does not apply). */
  overpressureMult: number;
  /** Extra Echo repeats this second (0 when not a pulse second). */
  echoCopies: number;
  critChance: number;
  critMult: number;
  /** Uncertainty Coil ranges (each rolls ×1..×(1 + range)). */
  coilRanges: number[];
  /** Step 6 factor. */
  singularityMult: number;
  /** Tick-event parts that apply this second (pulse sources, Overpressure, Echo) as factors. */
  eventParts: Part[];
  /** Active set bonus values per category (0 = inactive). */
  sets: SetValues;
}

function coreLabel(id: CoreId, n: number): string {
  return n > 1 ? `${CORES[id].name} ×${n}` : CORES[id].name;
}

const SET_LABEL: Record<Category, string> = {
  fission: 'Critical Mass (Fission set)',
  control: 'Steady State (Control set)',
  pulse: 'Resonance (Pulse set)',
  grid: 'Interconnect (Grid set)',
  exotic: 'Quantum Luck (Exotic set)',
};

const FISSION_BASE: CoreId[] = ['generator', 'superconductor', 'converter', 'thorium'];

export function computeBreakdown(ctx: ProductionContext, build: BuildInfo = analyzeBuild(ctx.slots, ctx.perks, ctx.mastery)): ProductionBreakdown {
  const { counts, sums, perks, sets } = build;
  const t = Math.max(1, Math.min(TICKS_PER_CYCLE, Math.floor(ctx.t) || 1));
  const elapsed = t - 1;
  const stage = Math.max(1, Math.floor(ctx.stage) || 1);

  // Step 1: base.
  const baseParts: Part[] = [{ kind: 'reactor', source: 'reactor', label: 'Reactor', value: ctx.startingBase }];
  const addBase = (id: CoreId, value: number) => {
    if (counts[id] > 0 && value !== 0) baseParts.push({ kind: 'core', source: id, label: coreLabel(id, counts[id]), value });
  };
  addBase('generator', sums.generator);
  addBase('superconductor', sums.superconductor);
  addBase('converter', sums.converter * elapsed);
  addBase('thorium', sums.thorium * stage);
  addBase('surge', sums.surge * build.categories.pulse);
  addBase('recycler', sums.recycler * build.empty);
  addBase('substation', sums.substation * build.totalLevels);
  if (sets.fission > 0) {
    const fissionBase = baseParts.filter((p) => FISSION_BASE.includes(p.source as CoreId)).reduce((a, p) => a + p.value, 0);
    if (fissionBase > 0) baseParts.push({ kind: 'set', source: 'fission', label: SET_LABEL.fission, value: fissionBase * sets.fission });
  }
  if (perks.has('refinedFuel')) {
    const sub = baseParts.reduce((a, p) => a + p.value, 0);
    baseParts.push({ kind: 'perk', source: 'refinedFuel', label: 'Refined Fuel', value: sub * PERK_RULES.refinedFuelBase });
  }
  const base = safeNumber(baseParts.reduce((a, p) => a + p.value, 0));

  // Step 2: additive bucket.
  const pulseEvery = build.pulseEvery;
  const pulsesPassed = Math.floor(elapsed / pulseEvery);
  const additiveParts: Part[] = [];
  const addPct = (id: CoreId, value: number) => {
    if (counts[id] > 0 && value !== 0) additiveParts.push({ kind: 'core', source: id, label: coreLabel(id, counts[id]), value });
  };
  addPct('controlRods', sums.controlRods);
  addPct('amplifier', sums.amplifier * counts.generator);
  addPct('accelerator', sums.accelerator * elapsed);
  addPct('resonator', sums.resonator * build.installed);
  addPct('smartGrid', sums.smartGrid * build.distinctCategories);
  addPct('flux', sums.flux * pulsesPassed);
  addPct('chain', sums.chain * Math.max(0, ctx.critStacks));
  if (sets.grid > 0 && build.installed > 0)
    additiveParts.push({ kind: 'set', source: 'grid', label: SET_LABEL.grid, value: sets.grid * build.installed });
  if (perks.has('momentum') && elapsed > 0)
    additiveParts.push({ kind: 'perk', source: 'momentum', label: 'Momentum', value: PERK_RULES.momentumPerSecond * elapsed });
  if (perks.has('minimalism') && build.empty > 0)
    additiveParts.push({ kind: 'perk', source: 'minimalism', label: 'Minimalism', value: PERK_RULES.minimalismPerEmpty * build.empty });
  const additiveTotal = additiveParts.reduce((a, p) => a + p.value, 0);

  // Step 3: steady multipliers (Singularity listed too, applied at step 6).
  const multiplierParts: Part[] = [];
  if (counts.overclock > 0)
    multiplierParts.push({ kind: 'core', source: 'overclock', label: coreLabel('overclock', counts.overclock), value: build.turbineMult });
  if (counts.twin > 1) multiplierParts.push({ kind: 'core', source: 'twin', label: coreLabel('twin', counts.twin), value: build.twinMult });
  const controlMult = 1 + sets.control;
  if (sets.control > 0) multiplierParts.push({ kind: 'set', source: 'control', label: SET_LABEL.control, value: controlMult });
  if (counts.singularity > 0)
    multiplierParts.push({
      kind: 'core',
      source: 'singularity',
      label: coreLabel('singularity', counts.singularity),
      value: build.singularityMult,
    });

  const preEvents = safeNumber(base * (1 + additiveTotal) * build.turbineMult * build.twinMult * controlMult);

  // Step 4–5: tick events for this second.
  const isPulse = t % pulseEvery === 0;
  const eventParts: Part[] = [];
  let pulseMult = 1;
  if (isPulse) {
    const addEvent = (p: Part) => {
      if (p.value !== 1) {
        eventParts.push(p);
        pulseMult *= p.value;
      }
    };
    if (counts.capacitor > 0)
      addEvent({ kind: 'core', source: 'capacitor', label: coreLabel('capacitor', counts.capacitor), value: 1 + sums.capacitor });
    if (counts.cavity > 0) {
      let cav = 1;
      for (const s of ctx.slots) if (s?.id === 'cavity') cav *= 1 + coreValue('cavity', s.level);
      addEvent({ kind: 'core', source: 'cavity', label: coreLabel('cavity', counts.cavity), value: cav });
    }
    if (sets.pulse > 0) addEvent({ kind: 'set', source: 'pulse', label: SET_LABEL.pulse, value: 1 + sets.pulse });
    if (perks.has('harmonics')) addEvent({ kind: 'perk', source: 'harmonics', label: 'Harmonics', value: PERK_RULES.harmonicsMult });
  }
  const overpressureMult =
    perks.has('overpressure') && t % PERK_RULES.overpressureEvery === 0 ? PERK_RULES.overpressureMult : 1;
  if (overpressureMult > 1) eventParts.push({ kind: 'perk', source: 'overpressure', label: 'Overpressure', value: overpressureMult });
  const echoCopies = isPulse ? sums.echo : 0;
  if (echoCopies > 0) eventParts.push({ kind: 'core', source: 'echo', label: coreLabel('echo', counts.echo), value: 1 + echoCopies });

  return {
    baseParts,
    base,
    additiveParts,
    additiveTotal,
    multiplierParts,
    preEvents,
    rate: safeNumber(preEvents * build.singularityMult),
    pulseEvery,
    isPulse,
    pulseMult,
    overpressureMult,
    echoCopies,
    critChance: build.critChance,
    critMult: build.critMult,
    coilRanges: build.coilRanges,
    singularityMult: build.singularityMult,
    eventParts,
    sets,
  };
}

export interface TickOutput {
  amount: number;
  /** This second was a pulse second (pulse bonuses / Echo applied). */
  pulse: boolean;
  overpressure: boolean;
  /** Extra Echo repeats produced this second (0 = none). */
  echo: number;
  crit: boolean;
  /** Combined Uncertainty Coil factor rolled this second (1 without coils). */
  coilMult: number;
  breakdown: ProductionBreakdown;
}

/**
 * Steps 4–6 for one second. The RNG is used only when needed: one crit roll if crit chance > 0,
 * then one roll per Uncertainty Coil.
 */
export function resolveTick(b: ProductionBreakdown, rng: Rng): TickOutput {
  let amount = b.preEvents * b.pulseMult * b.overpressureMult;
  const crit = b.critChance > 0 && rng.next() < b.critChance;
  if (crit) amount *= b.critMult;
  let coilMult = 1;
  for (const r of b.coilRanges) coilMult *= 1 + r * rng.next();
  amount *= coilMult;
  amount *= 1 + b.echoCopies;
  amount *= b.singularityMult;
  return {
    amount: safeNumber(amount),
    pulse: b.isPulse,
    overpressure: b.overpressureMult > 1,
    echo: b.echoCopies,
    crit,
    coilMult,
    breakdown: b,
  };
}

/** Energy/s at the stage's first second (used for Battery Bank, Warm Start and Pre-charge). */
export function stageStartRate(ctx: Omit<ProductionContext, 't' | 'critStacks'>): number {
  return computeBreakdown({ ...ctx, t: 1, critStacks: 0 }).rate;
}
