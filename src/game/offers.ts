/** Upgrade offers: rarity weights by cycle and Lucky Lattice level, plus the fairness rule. */
import { MODULES, modulesOfRarity, type ModuleId, type Rarity, type Slots } from './modules';
import { emptySlotCount } from './production';
import type { Rng } from './rng';

export const OFFER_SIZE = 3;

export const RARITY_WEIGHTS = {
  /** Weights (percent) after cycle 1; linearly interpolated up to `last` at cycle 10. */
  first: { common: 80, rare: 18, legendary: 2 },
  last: { common: 45, rare: 40, legendary: 15 },
  /** Per Lucky Lattice level: points moved from common to rare / legendary. */
  luckRare: 4,
  luckLegendary: 2,
};

export type RarityWeights = Record<Rarity, number>;

/** Rarity weights (percent, sum 100) for the offer made after `cycle` was cleared. */
export function rarityWeights(cycle: number, luckLevel: number): RarityWeights {
  const f = Math.min(1, Math.max(0, (cycle - 1) / 9));
  const { first, last, luckRare, luckLegendary } = RARITY_WEIGHTS;
  const rare = first.rare + (last.rare - first.rare) * f + luckRare * luckLevel;
  const legendary = first.legendary + (last.legendary - first.legendary) * f + luckLegendary * luckLevel;
  return { common: 100 - rare - legendary, rare, legendary };
}

/**
 * Modules that count for the fairness rule given the current slots. Recycler only counts when
 * at least one slot would still be empty after installing it.
 */
export function isFlatFor(id: ModuleId, slots: Slots): boolean {
  if (id === 'recycler') return emptySlotCount(slots) >= 2;
  return MODULES[id].flat;
}

function rollRarity(weights: RarityWeights, rng: Rng): Rarity {
  const r = rng.next() * 100;
  if (r < weights.common) return 'common';
  if (r < weights.common + weights.rare) return 'rare';
  return 'legendary';
}

/**
 * Three distinct modules. If none raises flat base production, one random card is replaced
 * by a random flat module so no offer can dead-end a run.
 */
export function generateOffer(cycle: number, luckLevel: number, slots: Slots, rng: Rng): ModuleId[] {
  const weights = rarityWeights(cycle, luckLevel);
  const offer: ModuleId[] = [];
  while (offer.length < OFFER_SIZE) {
    const pool = modulesOfRarity(rollRarity(weights, rng)).filter((id) => !offer.includes(id));
    if (pool.length === 0) continue;
    offer.push(pool[rng.int(pool.length)]);
  }
  if (!offer.some((id) => isFlatFor(id, slots))) {
    const flatPool = (Object.keys(MODULES) as ModuleId[]).filter((id) => isFlatFor(id, slots) && !offer.includes(id));
    offer[rng.int(OFFER_SIZE)] = flatPool[rng.int(flatPool.length)];
  }
  return offer;
}
