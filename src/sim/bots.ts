/** Bot strategies for the balance simulation. */
import {
  CORES,
  applyPlacement,
  cycleTarget,
  placementFor,
  type Category,
  type CoreId,
  type PerkId,
  type Placement,
  type Rng,
  type RunState,
  type Slots,
} from '../game';
import { expectedStage } from './project';

export type Decision = { kind: 'pick'; index: number; slot: number } | { kind: 'skip' } | { kind: 'reroll' };

export interface Bot {
  name: string;
  decide(s: RunState, rng: Rng): Decision;
  decidePerk(s: RunState, rng: Rng): number;
}

interface Option {
  d: Decision;
  slots: Slots;
  placement: Placement | 'skip';
  /** Category of the core in the target slot before the move (replace only). */
  replaced: CoreId | null;
  value: number;
}

const project = (s: RunState, slots: Slots, stage = s.cycle + 1, perks: readonly PerkId[] = s.perks) =>
  expectedStage({ slots, config: s.config, perks }, stage);

/** Every legal pick/placement plus skip, with its projected next-stage output. */
function options(s: RunState): Option[] {
  const out: Option[] = [{ d: { kind: 'skip' }, slots: s.slots, placement: 'skip', replaced: null, value: project(s, s.slots) }];
  s.offer.forEach((id, index) => {
    const seen = new Set<string>();
    s.slots.forEach((cur, slot) => {
      const key = cur ? `${cur.id}:${cur.level}` : 'empty';
      if (seen.has(key)) return;
      seen.add(key);
      const placement = placementFor(s.slots, id, slot);
      if (placement === 'maxed') return;
      const slots = applyPlacement(s.slots, id, slot, s.perks);
      out.push({ d: { kind: 'pick', index, slot }, slots, placement, replaced: cur?.id ?? null, value: project(s, slots) });
    });
  });
  return out;
}

const best = <T extends { value: number }>(xs: T[]): T => xs.reduce((a, b) => (b.value > a.value ? b : a));

/** Projection with empty slots imagined as level-1 Fuel Rods, a few stages ahead. */
const potential = (s: RunState, slots: Slots) =>
  project(
    s,
    slots.map((m) => m ?? { id: 'generator', level: 1 }),
    s.cycle + 4,
  );

const SAFETY = 1.1;

/** Picks by long-term potential among options that keep the next stage safe; else the best projection. */
function choose(s: RunState, opts: Option[], fallback: Option[] = opts, bias: (o: Option) => number = () => 1): Option | null {
  const need = cycleTarget(s.cycle + 1) * SAFETY;
  const safe = opts.filter((o) => o.value >= need);
  if (safe.length === 0) {
    if (opts !== fallback) return null;
    return best(fallback);
  }
  return best(safe.map((o) => ({ ...o, value: potential(s, o.slots) * bias(o) + o.value * 1e-9 })));
}

/** Heuristic value of perks that do not change production directly. */
const PERK_HEURISTIC: Partial<Record<PerkId, number>> = {
  freshStock: 1.06,
  prospecting: 1.06,
  wideCatalogue: 1.1,
  rapidPrototyping: 1.12,
  prefabCores: 1.1,
};

function smartPerk(s: RunState): number {
  let bestI = 0;
  let bestV = -1;
  s.perkOffer.forEach((p, i) => {
    const perks = [...s.perks, p];
    const slots = p === 'expansionBay' ? [...s.slots, null] : s.slots;
    const filled = slots.map((m) => m ?? { id: 'generator' as CoreId, level: 1 });
    const v = project(s, filled, s.cycle + 4, perks) * (PERK_HEURISTIC[p] ?? 1);
    if (v > bestV) {
      bestV = v;
      bestI = i;
    }
  });
  return bestI;
}

export const smartBot: Bot = {
  name: 'smart',
  decide: (s) => {
    const o = choose(s, options(s));
    if (o && o.d.kind === 'skip' && s.freeRerolls + s.rerollsLeft > 0) return { kind: 'reroll' };
    return o!.d;
  },
  decidePerk: smartPerk,
};

/** Smart, but prefers upgrading an installed core whenever an upgrade is safe. */
export const upgraderBot: Bot = {
  name: 'smart, prefers upgrades',
  decide: (s) => {
    const opts = options(s);
    const up = choose(
      s,
      opts.filter((o) => o.placement === 'upgrade'),
      opts,
    );
    return (up ?? choose(s, opts))!.d;
  },
  decidePerk: smartPerk,
};

/** Smart, but never upgrades unless nothing else is safe: always a new copy. */
export const copiesBot: Bot = {
  name: 'smart, prefers copies',
  decide: (s) => {
    const opts = options(s);
    const o = choose(
      s,
      opts.filter((x) => x.placement !== 'upgrade'),
      opts,
    );
    return (o ?? choose(s, opts))!.d;
  },
  decidePerk: smartPerk,
};

export const randomBot: Bot = {
  name: 'random picks',
  decide(s, rng) {
    const index = rng.int(s.offer.length);
    const id = s.offer[index];
    const empty = s.slots.indexOf(null);
    const same = s.slots.findIndex((m) => m?.id === id && placementFor(s.slots, id, s.slots.indexOf(m)) === 'upgrade');
    if (same >= 0 && (empty < 0 || rng.next() < 0.5)) return { kind: 'pick', index, slot: same };
    if (empty >= 0) return { kind: 'pick', index, slot: empty };
    const legal = s.slots.map((_, i) => i).filter((i) => placementFor(s.slots, id, i) !== 'maxed');
    if (legal.length === 0) return { kind: 'skip' };
    return { kind: 'pick', index, slot: legal[rng.int(legal.length)] };
  },
  decidePerk: (s, rng) => rng.int(s.perkOffer.length),
};

/**
 * Category-focused bot: plays like the smart bot, but scores cores of its category ×THEME_BIAS
 * (upgrading them, filling empty slots with them, or replacing off-category cores) and never
 * replaces its own category's cores. Rerolls offers without any core of its category.
 */
const THEME_BIAS = 1.35;
function categoryBot(category: Category, label: string): Bot {
  const inCat = (id: CoreId | null) => !!id && CORES[id].category === category;
  return {
    name: `${label} focus`,
    decide(s) {
      const opts = options(s).filter((x) => !(x.placement === 'replace' && inCat(x.replaced)));
      if (!s.offer.some(inCat) && s.freeRerolls + s.rerollsLeft > 0) return { kind: 'reroll' };
      const onTheme = (o: Option) => o.d.kind === 'pick' && inCat(s.offer[o.d.index]);
      return (choose(s, opts, opts, (o) => (onTheme(o) ? THEME_BIAS : 1)) ?? best(opts)).d;
    },
    decidePerk: smartPerk,
  };
}

export const CATEGORY_BOTS: Bot[] = [
  categoryBot('fission', 'Fission'),
  categoryBot('control', 'Control'),
  categoryBot('pulse', 'Pulse'),
  categoryBot('grid', 'Grid'),
  categoryBot('exotic', 'Exotic'),
];

export const BOTS: Bot[] = [randomBot, ...CATEGORY_BOTS, copiesBot, upgraderBot, smartBot];

