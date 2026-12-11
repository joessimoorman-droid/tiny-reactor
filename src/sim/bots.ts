/** Bot strategies for the balance simulation. */
import {
  BALANCE,
  countModules,
  cycleTarget,
  projectCycle,
  type ModuleCounts,
  type ModuleId,
  type Rng,
  type RunState,
  type Slots,
} from '../game';

export type Decision = { kind: 'pick'; index: number; slot?: number } | { kind: 'skip' } | { kind: 'reroll' };

export interface Bot {
  name: string;
  decide(s: RunState, rng: Rng): Decision;
}

const project = (s: RunState, slots: Slots) => projectCycle(slots, s.config);

function applyDecision(s: RunState, d: Decision): Slots {
  if (d.kind !== 'pick') return s.slots;
  const slots = [...s.slots];
  slots[d.slot ?? slots.indexOf(null)] = s.offer[d.index];
  return slots;
}

/** Every legal pick/placement plus skip, with its projected next-cycle output. */
function options(s: RunState, allowed?: (id: ModuleId) => boolean): { d: Decision; value: number }[] {
  const out: { d: Decision; value: number }[] = [{ d: { kind: 'skip' }, value: project(s, s.slots) }];
  const empty = s.slots.indexOf(null);
  s.offer.forEach((id, index) => {
    if (allowed && !allowed(id)) return;
    const targets = new Set<number>();
    if (empty >= 0) targets.add(empty);
    const seen = new Set<ModuleId>();
    s.slots.forEach((m, i) => {
      if (m && !seen.has(m)) {
        seen.add(m);
        targets.add(i);
      }
    });
    for (const slot of targets) {
      const d: Decision = { kind: 'pick', index, slot };
      out.push({ d, value: project(s, applyDecision(s, d)) });
    }
  });
  return out;
}

function best(opts: { d: Decision; value: number }[]): { d: Decision; value: number } {
  return opts.reduce((a, b) => (b.value > a.value ? b : a));
}

/** Projection with empty slots imagined as Generators: credits multipliers for future flat picks. */
const potential = (s: RunState, slots: Slots) => project(s, slots.map((m) => m ?? 'generator'));

/**
 * Smart bot: among choices whose projected next cycle clears the next target with a margin,
 * takes the one with the best long-term potential; if none is safe, maximises the projection.
 * Rerolls when nothing improves the build.
 */
export const smartBot: Bot = {
  name: 'smart (projection)',
  decide(s) {
    const opts = options(s);
    const need = cycleTarget(s.cycle + 1) * 1.1;
    const safe = opts.filter((o) => o.value >= need);
    if (safe.length === 0) return best(opts).d;
    const scored = safe.map((o) => ({ d: o.d, value: potential(s, applyDecision(s, o.d)) + o.value * 1e-6 }));
    const top = best(scored);
    if (top.d.kind === 'skip' && s.rerollsLeft > 0) return { kind: 'reroll' };
    return top.d;
  },
};

export const randomBot: Bot = {
  name: 'random picks',
  decide(s, rng) {
    const index = rng.int(s.offer.length);
    const empty = s.slots.indexOf(null);
    return { kind: 'pick', index, slot: empty >= 0 ? empty : rng.int(s.slots.length) };
  },
};

type Score = (id: ModuleId, c: ModuleCounts) => number | null;

/**
 * Themed bot: takes the highest-scoring wanted card, replacing the least wanted module when full.
 * With no wanted card it fills empty slots with the best projected card. If its choice would
 * miss the next target, it falls back to the smart choice (a sensible player would too).
 */
function themedBot(name: string, score: Score, survive = true): Bot {
  return {
    name,
    decide(s) {
      const c = countModules(s.slots);
      const sc = (id: ModuleId | null) => (id ? (score(id, c) ?? -Infinity) : -Infinity);
      let d: Decision = { kind: 'skip' };
      let bestIdx = -1;
      s.offer.forEach((id, i) => {
        if (score(id, c) !== null && (bestIdx < 0 || sc(id) > sc(s.offer[bestIdx]))) bestIdx = i;
      });
      const empty = s.slots.indexOf(null);
      if (bestIdx >= 0) {
        if (empty >= 0) d = { kind: 'pick', index: bestIdx, slot: empty };
        else {
          let worst = 0;
          s.slots.forEach((m, i) => {
            if (sc(m) < sc(s.slots[worst])) worst = i;
          });
          if (sc(s.slots[worst]) < sc(s.offer[bestIdx])) d = { kind: 'pick', index: bestIdx, slot: worst };
        }
      } else if (empty >= 0) {
        d = best(options(s).filter((o) => o.d.kind === 'pick' && o.d.slot === empty)).d;
      }
      if (survive) {
        const value = project(s, applyDecision(s, d));
        if (value < cycleTarget(s.cycle + 1)) {
          const top = best(options(s));
          if (top.value > value) return top.d;
        }
      }
      return d;
    },
  };
}

const ranked =
  (...ids: ModuleId[]): Score =>
  (id) => {
    const i = ids.indexOf(id);
    return i < 0 ? null : ids.length - i;
  };

export const greedyFlatBot = themedBot(
  'greedy flat',
  (id) =>
    ({
      superconductor: BALANCE.superconductorBase,
      generator: BALANCE.generatorBase,
      converter: BALANCE.converterPerTick * 9.5,
      recycler: 1,
    })[id as string] ?? null,
  false,
);

export const genAmpBot = themedBot('Generator+Amplifier', (id, c) => {
  if (id === 'generator') return c.generator <= c.amplifier + 1 ? 10 : 8;
  if (id === 'amplifier') return c.amplifier < c.generator ? 9 : 7;
  return ranked('overclock', 'singularity')(id, c);
});

export const capEchoBot = themedBot('Capacitor+Echo', ranked('echo', 'capacitor', 'singularity', 'superconductor', 'overclock'));

export const accelBot = themedBot('Accelerator+multipliers', ranked('singularity', 'accelerator', 'overclock', 'superconductor'));

export const twinBot = themedBot('Twin Core stacking', ranked('twin', 'singularity', 'superconductor'));

export const resonatorBot = themedBot('Resonator+Critical', ranked('singularity', 'resonator', 'critical', 'superconductor', 'overclock'));

/** Keeps slots empty for Recyclers: only takes Recyclers and multipliers, and only if they help. */
export const recyclerBot: Bot = {
  name: 'Recycler (empty slots)',
  decide(s) {
    const allowed = new Set<ModuleId>(['recycler', 'overclock', 'singularity', 'capacitor', 'echo', 'critical', 'battery']);
    const opts = options(s, (id) => allowed.has(id));
    const top = best(opts);
    if (top.value < cycleTarget(s.cycle + 1)) {
      const any = best(options(s));
      if (any.value > top.value) return any.d;
    }
    return top.d;
  },
};

export const BOTS: Bot[] = [randomBot, greedyFlatBot, genAmpBot, capEchoBot, accelBot, recyclerBot, twinBot, resonatorBot, smartBot];
