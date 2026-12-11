/** Core offers: rarity weights by stage and luck, unlocked pool, and the fairness rule. */
import { CORES, CORE_IDS, emptySlotCount, type CoreId, type Rarity, type Slots } from './cores';
import type { Rng } from './rng';

export const OFFER_SIZE = 3;

export const RARITY_WEIGHTS = {
  /** Weights (percent) after stage 1; linearly interpolated up to `last` at stage `lastStage`. */
  first: { common: 80, rare: 18, legendary: 2 },
  last: { common: 45, rare: 40, legendary: 15 },
  lastStage: 16,
  /** Per luck level (Lucky Lattice, Prospecting): points moved from common to rare / legendary. */
  luckRare: 4,
  luckLegendary: 2,
};

export type RarityWeights = Record<Rarity, number>;

/** Rarity weights (percent, sum 100) for the offer made after `cycle` was cleared. */
export function rarityWeights(cycle: number, luckLevel: number): RarityWeights {
  const { first, last, lastStage, luckRare, luckLegendary } = RARITY_WEIGHTS;
  const f = Math.min(1, Math.max(0, (cycle - 1) / (lastStage - 1)));
  const rare = first.rare + (last.rare - first.rare) * f + luckRare * luckLevel;
  const legendary = first.legendary + (last.legendary - first.legendary) * f + luckLegendary * luckLevel;
  return { common: 100 - rare - legendary, rare, legendary };
}

/**
 * Cores that count for the fairness rule given the current slots. Fuel Recycler only counts
 * when at least one slot would still be empty after installing it.
 */
export function isFlatFor(id: CoreId, slots: Slots): boolean {
  if (id === 'recycler') return emptySlotCount(slots) >= 2;
  return CORES[id].flat;
}

export interface OfferContext {
  cycle: number;
  luckLevel: number;
  slots: Slots;
  /** Cores that may be offered (unlocked ones). */
  pool: readonly CoreId[];
  size?: number;
}

function rollRarity(weights: RarityWeights, rng: Rng): Rarity {
  const r = rng.next() * 100;
  if (r < weights.common) return 'common';
  if (r < weights.common + weights.rare) return 'rare';
  return 'legendary';
}

/**
 * `size` distinct cores. Each card rolls a rarity, then a uniform unlocked core of that rarity not
 * already in the offer. If no card raises flat base production, one random card is replaced by a
 * random flat core, so no offer can dead-end a run.
 */
export function generateOffer(ctx: OfferContext, rng: Rng): CoreId[] {
  const size = Math.min(ctx.size ?? OFFER_SIZE, ctx.pool.length);
  const weights = rarityWeights(ctx.cycle, ctx.luckLevel);
  const offer: CoreId[] = [];
  let guard = 0;
  while (offer.length < size && guard++ < 1000) {
    const rarity = rollRarity(weights, rng);
    const pool = ctx.pool.filter((id) => CORES[id].rarity === rarity && !offer.includes(id));
    if (pool.length === 0) continue;
    offer.push(pool[rng.int(pool.length)]);
  }
  // Fallback (only with tiny pools): fill from any remaining core.
  for (const id of ctx.pool) if (offer.length < size && !offer.includes(id)) offer.push(id);
  if (offer.length > 0 && !offer.some((id) => isFlatFor(id, ctx.slots))) {
    const flatPool = ctx.pool.filter((id) => isFlatFor(id, ctx.slots) && !offer.includes(id));
    if (flatPool.length > 0) offer[rng.int(offer.length)] = flatPool[rng.int(flatPool.length)];
  }
  return offer;
}

/** Cores that can be offered given the unlocked locked-cores. */
export function corePool(unlocked: readonly CoreId[]): CoreId[] {
  return CORE_IDS.filter((id) => !CORES[id].locked || unlocked.includes(id));
}
