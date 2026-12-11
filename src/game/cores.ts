/**
 * Core definitions: 24 cores in 5 categories. Every number a rule reads lives here, and all
 * card/tooltip text is generated from these numbers so text always matches the rules.
 *
 * Each core has a level from 1 to MAX_CORE_LEVEL (5 upgrades). Its main value at level L is
 * `base + perLevel × (L − 1)` (see `coreValue`). Text states rules plainly, never worked examples.
 */

export type CoreId =
  // Fission (flat base production)
  | 'generator'
  | 'superconductor'
  | 'converter'
  | 'thorium'
  // Control (steady % and multipliers)
  | 'controlRods'
  | 'overclock'
  | 'amplifier'
  | 'accelerator'
  // Pulse (pulse-second effects)
  | 'surge'
  | 'capacitor'
  | 'flux'
  | 'echo'
  | 'cavity'
  // Grid (slot / structure based)
  | 'recycler'
  | 'battery'
  | 'resonator'
  | 'twin'
  | 'substation'
  | 'smartGrid'
  // Exotic (chance and the final multiplier)
  | 'coil'
  | 'critical'
  | 'lens'
  | 'singularity'
  | 'chain';

export type Category = 'fission' | 'control' | 'pulse' | 'grid' | 'exotic';
export type Rarity = 'common' | 'rare' | 'legendary';

export const CATEGORY_IDS: Category[] = ['fission', 'control', 'pulse', 'grid', 'exotic'];

/** Level 1 = freshly installed; 5 upgrades reach the maximum. */
export const MAX_CORE_LEVEL = 6;

/** Global rule constants (not tied to one core's level). */
export const RULES = {
  /** Pulse seconds: every 5th second of a stage (every 4th with a Resonant Cavity). */
  pulseEvery: 5,
  cavityPulseEvery: 4,
  /** Crit multiplier before Cherenkov Lens / set / perk bonuses. */
  critMult: 3,
  /** Per-core crit chance never exceeds this. */
  maxCoreCritChance: 0.95,
  /** Crit chance each Cherenkov Lens adds (not level-scaled). */
  lensCritChance: 0.05,
};

export interface InstalledCore {
  id: CoreId;
  /** 1..MAX_CORE_LEVEL */
  level: number;
}

export type Slot = InstalledCore | null;
export type Slots = Slot[];

export interface CoreDef {
  id: CoreId;
  name: string;
  category: Category;
  rarity: Rarity;
  /** Key the UI maps to an icon/glyph. */
  icon: string;
  /** Requires a research unlock before it can be offered. */
  locked: boolean;
  /** Raises flat base production (offer fairness rule; Fuel Recycler is conditional, see offers.ts). */
  flat: boolean;
  /** Main value at level 1 and its increase per upgrade level. */
  base: number;
  perLevel: number;
  /** One-line summary for cards (level-1 value). */
  description: string;
  /** Exact rule: what it does, how it scales per level, how copies stack. No worked examples. */
  tooltip: string;
  /** Short effect line for a given level, e.g. "+4 base energy/s". */
  effect: (level: number) => string;
}

/** Formats a number compactly (no trailing zeros). */
export function fmtNum(x: number): string {
  if (!Number.isFinite(x)) return '∞';
  return Number.isInteger(x) ? String(x) : String(parseFloat(x.toFixed(2)));
}
export const fmtPct = (x: number): string => `${fmtNum(Math.round(x * 1000) / 10)}%`;

interface Spec {
  name: string;
  category: Category;
  rarity: Rarity;
  icon: string;
  locked?: boolean;
  flat?: boolean;
  base: number;
  perLevel: number;
  /** Effect text for a value. */
  text: (v: number) => string;
  /** Text for the per-level increase. */
  step: (dv: number) => string;
  /** Extra rule details (order, conditions). */
  rule?: string;
  /** How copies combine. */
  stack: string;
}

const pct = fmtPct;
const n = fmtNum;

const SPECS: Record<CoreId, Spec> = {
  generator: {
    name: 'Fuel Rod',
    category: 'fission',
    rarity: 'common',
    icon: 'bolt',
    flat: true,
    base: 2,
    perLevel: 1.5,
    text: (v) => `+${n(v)} base energy/s.`,
    step: (d) => `+${n(d)} base energy/s`,
    stack: 'Copies add up.',
  },
  superconductor: {
    name: 'Enriched Rod',
    category: 'fission',
    rarity: 'common',
    icon: 'wave',
    flat: true,
    base: 4,
    perLevel: 3,
    text: (v) => `+${n(v)} base energy/s.`,
    step: (d) => `+${n(d)} base energy/s`,
    stack: 'Copies add up.',
  },
  converter: {
    name: 'Breeder Rod',
    category: 'fission',
    rarity: 'common',
    icon: 'gear',
    flat: true,
    base: 0.2,
    perLevel: 0.15,
    text: (v) => `Base energy/s grows by +${n(v)} every second of the stage.`,
    step: (d) => `+${n(d)} growth per second`,
    rule: 'The growth resets at the start of each stage.',
    stack: 'Copies add up.',
  },
  thorium: {
    name: 'Thorium Reserve',
    category: 'fission',
    rarity: 'rare',
    icon: 'thorium',
    locked: true,
    flat: true,
    base: 0.5,
    perLevel: 0.35,
    text: (v) => `+${n(v)} base energy/s for every stage number.`,
    step: (d) => `+${n(d)} per stage number`,
    rule: 'Grows as the run goes on: the bonus uses the number of the stage being played.',
    stack: 'Copies add up.',
  },
  controlRods: {
    name: 'Control Rods',
    category: 'control',
    rarity: 'common',
    icon: 'rods',
    base: 0.35,
    perLevel: 0.2,
    text: (v) => `+${pct(v)} production.`,
    step: (d) => `+${pct(d)}`,
    rule: 'Additive bonus (step 2).',
    stack: 'Copies add up.',
  },
  overclock: {
    name: 'Turbine',
    category: 'control',
    rarity: 'rare',
    icon: 'gauge',
    base: 1.5,
    perLevel: 0.25,
    text: (v) => `×${n(v)} production.`,
    step: (d) => `+${n(d)} to its multiplier`,
    rule: 'Steady multiplier (step 3).',
    stack: 'Copies multiply together.',
  },
  amplifier: {
    name: 'Neutron Reflector',
    category: 'control',
    rarity: 'rare',
    icon: 'amp',
    base: 0.6,
    perLevel: 0.3,
    text: (v) => `+${pct(v)} production for each installed Fuel Rod.`,
    step: (d) => `+${pct(d)} per Fuel Rod`,
    rule: 'Additive bonus (step 2). Counts Fuel Rod copies, not their levels.',
    stack: 'Copies add up.',
  },
  accelerator: {
    name: 'Heat Exchanger',
    category: 'control',
    rarity: 'rare',
    icon: 'rocket',
    base: 0.06,
    perLevel: 0.03,
    text: (v) => `+${pct(v)} production for every second already elapsed in the stage.`,
    step: (d) => `+${pct(d)} per second`,
    rule: 'Additive bonus (step 2), resets each stage.',
    stack: 'Copies add up.',
  },
  surge: {
    name: 'Surge Tank',
    category: 'pulse',
    rarity: 'common',
    icon: 'surge',
    flat: true,
    base: 1.5,
    perLevel: 0.5,
    text: (v) => `+${n(v)} base energy/s for each installed Pulse core.`,
    step: (d) => `+${n(d)} per Pulse core`,
    rule: 'Counts every Pulse core copy, itself included.',
    stack: 'Copies add up.',
  },
  capacitor: {
    name: 'Capacitor Bank',
    category: 'pulse',
    rarity: 'rare',
    icon: 'capacitor',
    base: 3,
    perLevel: 1,
    text: (v) => `Pulse seconds produce +${pct(v)}.`,
    step: (d) => `+${pct(d)} on pulse seconds`,
    rule: 'Pulse seconds are every 5th second, or every 4th with a Resonant Cavity (step 4).',
    stack: 'Copies add up into one pulse bonus.',
  },
  flux: {
    name: 'Flux Pump',
    category: 'pulse',
    rarity: 'rare',
    icon: 'flux',
    base: 0.15,
    perLevel: 0.075,
    text: (v) => `+${pct(v)} production for every pulse second already passed this stage.`,
    step: (d) => `+${pct(d)} per passed pulse`,
    rule: 'Additive bonus (step 2), resets each stage.',
    stack: 'Copies add up.',
  },
  echo: {
    name: 'Echo Chamber',
    category: 'pulse',
    rarity: 'legendary',
    icon: 'echo',
    base: 1,
    perLevel: 0.4,
    text: (v) => `Each pulse second's output is produced ${n(v)} more time${v === 1 ? '' : 's'}.`,
    step: (d) => `+${n(d)} repeats`,
    rule: 'Applies after pulse bonuses and crits (step 5). Echoes never trigger other effects.',
    stack: 'Copies add their repeats.',
  },
  cavity: {
    name: 'Resonant Cavity',
    category: 'pulse',
    rarity: 'legendary',
    icon: 'cavity',
    locked: true,
    base: 0.3,
    perLevel: 0.15,
    text: (v) => `Pulse seconds come every 4th second instead of every 5th, and produce ×${n(1 + v)}.`,
    step: (d) => `+${n(d)} to its pulse multiplier`,
    rule: 'Changes the pulse rhythm for every pulse effect.',
    stack: 'Copies multiply their pulse multipliers; the rhythm stays every 4th second.',
  },
  recycler: {
    name: 'Fuel Recycler',
    category: 'grid',
    rarity: 'common',
    icon: 'recycle',
    flat: true,
    base: 4,
    perLevel: 2,
    text: (v) => `+${n(v)} base energy/s for every empty slot.`,
    step: (d) => `+${n(d)} per empty slot`,
    stack: 'Each copy counts all empty slots again.',
  },
  battery: {
    name: 'Battery Bank',
    category: 'grid',
    rarity: 'common',
    icon: 'battery',
    base: 4,
    perLevel: 2,
    text: (v) => `Start each stage with ${n(v)} seconds' worth of energy.`,
    step: (d) => `+${n(d)} seconds`,
    rule: "Uses the energy/s at the stage's first second.",
    stack: 'Copies add their seconds.',
  },
  resonator: {
    name: 'Resonator',
    category: 'grid',
    rarity: 'rare',
    icon: 'resonance',
    base: 0.15,
    perLevel: 0.05,
    text: (v) => `+${pct(v)} production for every installed core.`,
    step: (d) => `+${pct(d)} per core`,
    rule: 'Additive bonus (step 2). Counts every installed core, itself included.',
    stack: 'Copies add up.',
  },
  twin: {
    name: 'Twin Core',
    category: 'grid',
    rarity: 'rare',
    icon: 'twin',
    base: 0.5,
    perLevel: 0.15,
    text: (v) => `×(1 + ${n(v)} per other Twin Core) production. Does nothing alone.`,
    step: (d) => `+${n(d)} per other Twin Core`,
    rule: 'Steady multiplier (step 3).',
    stack: 'Every copy applies its own multiplier, so copies compound.',
  },
  substation: {
    name: 'Substation',
    category: 'grid',
    rarity: 'rare',
    icon: 'substation',
    flat: true,
    base: 0.8,
    perLevel: 0.4,
    text: (v) => `+${n(v)} base energy/s for every level of every installed core.`,
    step: (d) => `+${n(d)} per core level`,
    rule: 'Counts the levels of all installed cores, its own included.',
    stack: 'Copies add up.',
  },
  smartGrid: {
    name: 'Smart Grid',
    category: 'grid',
    rarity: 'rare',
    icon: 'smartgrid',
    locked: true,
    base: 0.2,
    perLevel: 0.1,
    text: (v) => `+${pct(v)} production for every different category installed.`,
    step: (d) => `+${pct(d)} per category`,
    rule: 'Additive bonus (step 2). At most 5 categories.',
    stack: 'Copies add up.',
  },
  coil: {
    name: 'Uncertainty Coil',
    category: 'exotic',
    rarity: 'common',
    icon: 'coil',
    base: 0.5,
    perLevel: 0.25,
    text: (v) => `Each second, production is multiplied by a random amount between ×1 and ×${n(1 + v)}.`,
    step: (d) => `+${n(d)} to the top of its range`,
    rule: 'Rolled every second (step 4).',
    stack: 'Every copy rolls on its own and they multiply.',
  },
  critical: {
    name: 'Critical Core',
    category: 'exotic',
    rarity: 'rare',
    icon: 'crit',
    base: 0.2,
    perLevel: 0.05,
    text: (v) => `${pct(v)} chance each second to crit (×${RULES.critMult} that second).`,
    step: (d) => `+${pct(d)} chance`,
    rule: 'One crit roll per second (step 4); more chance never stacks crits.',
    stack: 'Copies combine as separate chances.',
  },
  lens: {
    name: 'Cherenkov Lens',
    category: 'exotic',
    rarity: 'rare',
    icon: 'lens',
    base: 1.5,
    perLevel: 0.5,
    text: (v) => `+${n(v)} to the crit multiplier, and +${pct(RULES.lensCritChance)} crit chance.`,
    step: (d) => `+${n(d)} to the crit multiplier`,
    rule: 'The crit chance part does not grow with levels.',
    stack: 'Copies add up.',
  },
  singularity: {
    name: 'Singularity',
    category: 'exotic',
    rarity: 'legendary',
    icon: 'singularity',
    base: 2,
    perLevel: 0.5,
    text: (v) => `×${n(v)} all production, applied last.`,
    step: (d) => `+${n(d)} to its multiplier`,
    rule: 'Step 6, after every other effect.',
    stack: 'Copies multiply together.',
  },
  chain: {
    name: 'Chain Reaction',
    category: 'exotic',
    rarity: 'legendary',
    icon: 'chain',
    locked: true,
    base: 0.1,
    perLevel: 0.05,
    text: (v) => `Every crit this stage adds +${pct(v)} production for the rest of the stage.`,
    step: (d) => `+${pct(d)} per crit`,
    rule: 'Additive bonus (step 2), resets each stage.',
    stack: 'Copies add up.',
  },
};

function buildDef(id: CoreId, s: Spec): CoreDef {
  const value = (level: number) => s.base + s.perLevel * (clampLevel(level) - 1);
  return {
    id,
    name: s.name,
    category: s.category,
    rarity: s.rarity,
    icon: s.icon,
    locked: s.locked ?? false,
    flat: s.flat ?? false,
    base: s.base,
    perLevel: s.perLevel,
    description: s.text(s.base),
    tooltip: [s.text(s.base), s.rule, `Each upgrade level: ${s.step(s.perLevel)}.`, s.stack].filter(Boolean).join(' '),
    effect: (level) => s.text(value(level)),
  };
}

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(MAX_CORE_LEVEL, Math.max(1, Math.floor(level)));
}

export const CORES: Record<CoreId, CoreDef> = Object.fromEntries(
  (Object.keys(SPECS) as CoreId[]).map((id) => [id, buildDef(id, SPECS[id])]),
) as Record<CoreId, CoreDef>;

export const CORE_IDS = Object.keys(CORES) as CoreId[];

/** Cores that need a research unlock. */
export const LOCKED_CORE_IDS = CORE_IDS.filter((id) => CORES[id].locked);

/** The core's main value at a level: base + perLevel × (level − 1). */
export function coreValue(id: CoreId, level: number): number {
  const d = CORES[id];
  return d.base + d.perLevel * (clampLevel(level) - 1);
}

export function coresOfRarity(rarity: Rarity): CoreId[] {
  return CORE_IDS.filter((id) => CORES[id].rarity === rarity);
}

export function coresOfCategory(category: Category): CoreId[] {
  return CORE_IDS.filter((id) => CORES[id].category === category);
}

export function isCoreId(x: unknown): x is CoreId {
  return typeof x === 'string' && (CORE_IDS as string[]).includes(x);
}

export type CoreCounts = Record<CoreId, number>;

/** Installed copies per core id (levels ignored). */
export function countCores(slots: Slots): CoreCounts {
  const counts = Object.fromEntries(CORE_IDS.map((id) => [id, 0])) as CoreCounts;
  for (const s of slots) if (s) counts[s.id]++;
  return counts;
}

/** Installed cores per category (each copy counts once, levels ignored). */
export function countCategories(slots: Slots): Record<Category, number> {
  const counts = { fission: 0, control: 0, pulse: 0, grid: 0, exotic: 0 };
  for (const s of slots) if (s) counts[CORES[s.id].category]++;
  return counts;
}

export function emptySlotCount(slots: Slots): number {
  return slots.filter((s) => s === null).length;
}

/** Convenience for tests and tools: `core('generator', 3)`. */
export const core = (id: CoreId, level = 1): InstalledCore => ({ id, level });
