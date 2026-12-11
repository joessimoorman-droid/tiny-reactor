/**
 * Production calculation, in the fixed order from DESIGN.md:
 * 1 base → 2 additive % bucket → 3 Overclock & Twin Core → 4 tick events (Capacitor, crit) → 5 Echo → 6 Singularity.
 */
import { BALANCE, MODULES, countModules, twinMult, type ModuleCounts, type ModuleId, type Slots } from './modules';
import type { Rng } from './rng';

export const TICKS_PER_CYCLE = 20;

/** Clamp to a finite, non-negative double (endless mode can grow without bound). */
export function safeNumber(x: number): number {
  if (Number.isNaN(x) || x < 0) return 0;
  return Math.min(x, Number.MAX_VALUE);
}

export interface Part {
  /** Module id, or 'core' for the reactor's own base production. */
  source: ModuleId | 'core';
  label: string;
  value: number;
}

export interface ProductionInput {
  slots: Slots;
  /** Base production without modules (2 + Ignition levels). */
  startingBase: number;
  /** Accumulated Converter bonus for this cycle. */
  converterBonus: number;
  /** Tick index within the cycle, 1..20. */
  t: number;
}

export interface ProductionBreakdown {
  /** Step 1 parts; their sum is `base`. */
  baseParts: Part[];
  base: number;
  /** Step 2 parts as fractions (0.25 = +25%); applied as ×(1 + additiveTotal). */
  additiveParts: Part[];
  additiveTotal: number;
  /** Steady multipliers (Overclock and Twin Core, step 3; Singularity, step 6) as factors. */
  multiplierParts: Part[];
  /** Steps 1–3: amount before tick events and Singularity. */
  preEvents: number;
  /** Displayed energy/sec: steps 1–3 × Singularity (the steady rate without tick events). */
  rate: number;
  /** Tick events for this tick (static info, crit not yet rolled). */
  capacitorMult: number;
  echoCopies: number;
  critChance: number;
  critMult: number;
  /** Step 6 factor (×2 per Singularity). */
  singularityMult: number;
}

export function emptySlotCount(slots: Slots): number {
  return slots.filter((s) => s === null).length;
}

function label(id: ModuleId, n: number): string {
  return n > 1 ? `${MODULES[id].name} ×${n}` : MODULES[id].name;
}

export function computeBreakdown(input: ProductionInput, counts: ModuleCounts = countModules(input.slots)): ProductionBreakdown {
  const { t } = input;
  const B = BALANCE;
  const empty = emptySlotCount(input.slots);
  const installed = input.slots.length - empty;

  const baseParts: Part[] = [{ source: 'core', label: 'Reactor core', value: input.startingBase }];
  const addBase = (id: ModuleId, value: number) => {
    if (counts[id] > 0 && value !== 0) baseParts.push({ source: id, label: label(id, counts[id]), value });
  };
  addBase('generator', B.generatorBase * counts.generator);
  addBase('superconductor', B.superconductorBase * counts.superconductor);
  addBase('recycler', B.recyclerPerEmpty * counts.recycler * empty);
  addBase('converter', input.converterBonus);
  const base = baseParts.reduce((a, p) => a + p.value, 0);

  const additiveParts: Part[] = [];
  const addPct = (id: ModuleId, value: number) => {
    if (counts[id] > 0 && value !== 0) additiveParts.push({ source: id, label: label(id, counts[id]), value });
  };
  addPct('amplifier', B.amplifierPerGenerator * counts.amplifier * counts.generator);
  addPct('resonator', B.resonatorPerModule * counts.resonator * installed);
  addPct('accelerator', B.acceleratorPerSecond * counts.accelerator * Math.max(0, t - 1));
  const additiveTotal = additiveParts.reduce((a, p) => a + p.value, 0);

  const multiplierParts: Part[] = [];
  const overclock = B.overclockMult ** counts.overclock;
  if (counts.overclock > 0) multiplierParts.push({ source: 'overclock', label: label('overclock', counts.overclock), value: overclock });
  const twin = twinMult(counts.twin);
  if (counts.twin > 1) multiplierParts.push({ source: 'twin', label: label('twin', counts.twin), value: twin });
  const singularity = B.singularityMult ** counts.singularity;
  if (counts.singularity > 0)
    multiplierParts.push({ source: 'singularity', label: label('singularity', counts.singularity), value: singularity });

  const preEvents = safeNumber(base * (1 + additiveTotal) * overclock * twin);
  const onBeat = (every: number) => t % every === 0;

  return {
    baseParts,
    base,
    additiveParts,
    additiveTotal,
    multiplierParts,
    preEvents,
    rate: safeNumber(preEvents * singularity),
    capacitorMult: onBeat(B.capacitorEvery) ? 1 + B.capacitorPerCopy * counts.capacitor : 1,
    echoCopies: onBeat(B.echoEvery) ? counts.echo : 0,
    critChance: counts.critical > 0 ? 1 - B.critBaseNoCrit ** counts.critical : 0,
    critMult: B.critMult,
    singularityMult: singularity,
  };
}

export interface TickOutput {
  amount: number;
  capacitor: boolean;
  /** Extra copies produced by Echo Core this tick (0 = no echo). */
  echo: number;
  crit: boolean;
  breakdown: ProductionBreakdown;
}

/** Steps 4–6 for one tick. Rolls the crit with `rng` only if a Critical Core is installed. */
export function resolveTick(b: ProductionBreakdown, rng: Rng): TickOutput {
  let amount = b.preEvents * b.capacitorMult;
  const crit = b.critChance > 0 && rng.next() < b.critChance;
  if (crit) amount *= b.critMult;
  amount *= 1 + b.echoCopies;
  amount *= b.singularityMult;
  return { amount: safeNumber(amount), capacitor: b.capacitorMult > 1, echo: b.echoCopies, crit, breakdown: b };
}

export interface ProjectionConfig {
  startingBase: number;
  startingEnergy: number;
}

/**
 * Expected energy at the end of a full cycle with these slots (crits use their expected value).
 * Deterministic; used by bots and handy for UI previews ("projected: 1234").
 */
export function projectCycle(slots: Slots, config: ProjectionConfig): number {
  const counts = countModules(slots);
  let energy = config.startingEnergy + BALANCE.batteryEnergy * counts.battery;
  let converterBonus = 0;
  for (let t = 1; t <= TICKS_PER_CYCLE; t++) {
    const b = computeBreakdown({ slots, startingBase: config.startingBase, converterBonus, t }, counts);
    const critExpected = 1 + b.critChance * (b.critMult - 1);
    energy += b.preEvents * b.capacitorMult * critExpected * (1 + b.echoCopies) * b.singularityMult;
    converterBonus += BALANCE.converterPerTick * counts.converter;
  }
  return safeNumber(energy);
}
