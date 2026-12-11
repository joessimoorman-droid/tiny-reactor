/**
 * Expected-value projection of a stage, for bots only (the game UI shows no forecasts).
 * Crits, Uncertainty Coils and Chain Reaction stacks use their expected values.
 */
import {
  TICKS_PER_CYCLE,
  analyzeBuild,
  computeBreakdown,
  headStartSeconds,
  safeNumber,
  type PerkId,
  type RunConfig,
  type Slots,
} from '../game';

export interface ProjectionInput {
  slots: Slots;
  config: RunConfig;
  perks: readonly PerkId[];
}

export function expectedStage(p: ProjectionInput, stage: number): number {
  const { slots, config, perks } = p;
  const build = analyzeBuild(slots, perks, config.mastery);
  const coilExp = build.coilRanges.reduce((a, r) => a * (1 + r / 2), 1);
  let energy = 0;
  let critStacks = 0;
  for (let t = 1; t <= TICKS_PER_CYCLE; t++) {
    const b = computeBreakdown(
      { slots, startingBase: config.startingBase, t, stage, perks, mastery: config.mastery, critStacks },
      build,
    );
    if (t === 1) energy = headStartSeconds({ slots, config, perks: [...perks] }, build) * b.rate;
    const critExp = 1 + b.critChance * (b.critMult - 1);
    energy += b.preEvents * b.pulseMult * b.overpressureMult * critExp * coilExp * (1 + b.echoCopies) * b.singularityMult;
    critStacks += b.critChance;
  }
  return safeNumber(energy);
}
