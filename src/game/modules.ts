/** Module definitions and the balance constants every rule reads from. */

export type ModuleId =
  | 'generator'
  | 'superconductor'
  | 'overclock'
  | 'amplifier'
  | 'capacitor'
  | 'echo'
  | 'battery'
  | 'accelerator'
  | 'recycler'
  | 'resonator'
  | 'twin'
  | 'critical'
  | 'converter'
  | 'singularity';

export type Rarity = 'common' | 'rare' | 'legendary';

/** Tunable numbers. Tooltips are generated from these so text always matches the rules. */
export const BALANCE = {
  generatorBase: 2,
  superconductorBase: 4,
  recyclerPerEmpty: 4,
  converterPerTick: 0.2,
  amplifierPerGenerator: 0.6,
  resonatorPerModule: 0.15,
  acceleratorPerSecond: 0.06,
  twinPerOther: 0.4,
  overclockMult: 1.5,
  capacitorPerCopy: 4,
  capacitorEvery: 5,
  echoEvery: 5,
  critBaseNoCrit: 0.8,
  critMult: 3,
  singularityMult: 2,
  batteryEnergy: 30,
};

export interface ModuleDef {
  id: ModuleId;
  name: string;
  rarity: Rarity;
  /** One-line summary for cards. */
  description: string;
  /** Exact rule text including how copies stack. */
  tooltip: string;
  /** Key the UI maps to an icon/glyph. */
  icon: string;
  /** Raises flat base production (used by the offer fairness rule). */
  flat: boolean;
}

const B = BALANCE;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(x < 10 ? 2 : 1).replace(/\.?0+$/, ''));

/** Total Twin Core factor for n copies: each copy gives ×(1 + k × (n − 1)). */
export function twinMult(n: number): number {
  return n > 1 ? (1 + B.twinPerOther * (n - 1)) ** n : 1;
}

export const MODULES: Record<ModuleId, ModuleDef> = {
  generator: {
    id: 'generator',
    name: 'Generator',
    rarity: 'common',
    description: `+${B.generatorBase} base energy/s.`,
    tooltip: `+${B.generatorBase} base production. Each copy adds another +${B.generatorBase}.`,
    icon: 'bolt',
    flat: true,
  },
  superconductor: {
    id: 'superconductor',
    name: 'Superconductor',
    rarity: 'common',
    description: `+${B.superconductorBase} base energy/s.`,
    tooltip: `+${B.superconductorBase} base production. Each copy adds another +${B.superconductorBase}.`,
    icon: 'wave',
    flat: true,
  },
  battery: {
    id: 'battery',
    name: 'Battery',
    rarity: 'common',
    description: `Start each cycle with +${B.batteryEnergy} energy.`,
    tooltip: `Start every cycle with +${B.batteryEnergy} energy. Each copy adds another +${B.batteryEnergy}. Not affected by multipliers.`,
    icon: 'battery',
    flat: false,
  },
  recycler: {
    id: 'recycler',
    name: 'Recycler',
    rarity: 'common',
    description: `+${B.recyclerPerEmpty} base energy/s per empty slot.`,
    tooltip: `+${B.recyclerPerEmpty} base production for every empty module slot. Each copy counts all empty slots again.`,
    icon: 'recycle',
    flat: true,
  },
  converter: {
    id: 'converter',
    name: 'Converter',
    rarity: 'common',
    description: `Base energy/s grows by +${B.converterPerTick} every second.`,
    tooltip: `After every second, base production grows by +${B.converterPerTick} (resets each cycle). Each copy adds another +${B.converterPerTick} per second.`,
    icon: 'gear',
    flat: true,
  },
  overclock: {
    id: 'overclock',
    name: 'Overclock',
    rarity: 'rare',
    description: `×${B.overclockMult} production.`,
    tooltip: `Multiplies production by ×${B.overclockMult}. Copies multiply together (2 = ×${fmt(B.overclockMult ** 2)}, 3 = ×${fmt(B.overclockMult ** 3)}).`,
    icon: 'gauge',
    flat: false,
  },
  amplifier: {
    id: 'amplifier',
    name: 'Amplifier',
    rarity: 'rare',
    description: `+${pct(B.amplifierPerGenerator)} production per Generator.`,
    tooltip: `+${pct(B.amplifierPerGenerator)} production for each installed Generator (additive bonus). Each copy adds another +${pct(B.amplifierPerGenerator)} per Generator.`,
    icon: 'amp',
    flat: false,
  },
  capacitor: {
    id: 'capacitor',
    name: 'Capacitor',
    rarity: 'rare',
    description: `Every ${B.capacitorEvery}th second produces ×${1 + B.capacitorPerCopy}.`,
    tooltip: `Every ${B.capacitorEvery}th second, that second's output is multiplied by ×(1 + ${B.capacitorPerCopy} × copies): 1 = ×${1 + B.capacitorPerCopy}, 2 = ×${1 + 2 * B.capacitorPerCopy}, 3 = ×${1 + 3 * B.capacitorPerCopy}.`,
    icon: 'capacitor',
    flat: false,
  },
  accelerator: {
    id: 'accelerator',
    name: 'Accelerator',
    rarity: 'rare',
    description: `+${pct(B.acceleratorPerSecond)} production per elapsed second of the cycle.`,
    tooltip: `+${pct(B.acceleratorPerSecond)} production for every second already elapsed in the cycle (additive bonus, resets each cycle). Each copy adds another +${pct(B.acceleratorPerSecond)} per second.`,
    icon: 'rocket',
    flat: false,
  },
  resonator: {
    id: 'resonator',
    name: 'Resonator',
    rarity: 'rare',
    description: `+${pct(B.resonatorPerModule)} production per installed module.`,
    tooltip: `+${pct(B.resonatorPerModule)} production for every installed module, itself included (additive bonus). Each copy adds another +${pct(B.resonatorPerModule)} per module.`,
    icon: 'resonance',
    flat: false,
  },
  twin: {
    id: 'twin',
    name: 'Twin Core',
    rarity: 'rare',
    description: `Each Twin Core: ×(1 + ${B.twinPerOther} per other Twin Core).`,
    tooltip: `Each Twin Core multiplies production by ×(1 + ${B.twinPerOther} × other Twin Cores), so copies compound: alone ×1, 2 = ×${fmt(twinMult(2))}, 3 = ×${fmt(twinMult(3))}, 4 = ×${fmt(twinMult(4))}, 5 = ×${fmt(twinMult(5))}.`,
    icon: 'twin',
    flat: false,
  },
  critical: {
    id: 'critical',
    name: 'Critical Core',
    rarity: 'rare',
    description: `${pct(1 - B.critBaseNoCrit)} chance per second to produce ×${B.critMult}.`,
    tooltip: `Each second, a chance to produce ×${B.critMult}. Copies raise the chance (1 − ${B.critBaseNoCrit}^copies: 1 = ${pct(1 - B.critBaseNoCrit)}, 2 = ${pct(1 - B.critBaseNoCrit ** 2)}, 3 = ${pct(1 - B.critBaseNoCrit ** 3)}); a crit is always ×${B.critMult}.`,
    icon: 'crit',
    flat: false,
  },
  echo: {
    id: 'echo',
    name: 'Echo Core',
    rarity: 'legendary',
    description: `Every ${B.echoEvery}th second is produced again.`,
    tooltip: `Every ${B.echoEvery}th second, that second's final output (after Capacitor and crits) is produced once more per copy: 1 = ×2, 2 = ×3. Echoes never trigger other effects.`,
    icon: 'echo',
    flat: false,
  },
  singularity: {
    id: 'singularity',
    name: 'Singularity',
    rarity: 'legendary',
    description: `×${B.singularityMult} all production.`,
    tooltip: `Multiplies all production by ×${B.singularityMult}, applied last. Copies multiply together (2 = ×${B.singularityMult ** 2}, 3 = ×${B.singularityMult ** 3}).`,
    icon: 'singularity',
    flat: false,
  },
};

export const MODULE_IDS = Object.keys(MODULES) as ModuleId[];

export function modulesOfRarity(rarity: Rarity): ModuleId[] {
  return MODULE_IDS.filter((id) => MODULES[id].rarity === rarity);
}

export type ModuleCounts = Record<ModuleId, number>;

export type Slots = (ModuleId | null)[];

export function countModules(slots: Slots): ModuleCounts {
  const counts = Object.fromEntries(MODULE_IDS.map((id) => [id, 0])) as ModuleCounts;
  for (const id of slots) if (id) counts[id]++;
  return counts;
}
