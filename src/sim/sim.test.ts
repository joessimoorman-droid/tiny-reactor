import { describe, expect, it } from 'vitest';
import { NO_UPGRADES, MAX_UPGRADES, core, createRng, resolveTick, computeBreakdown, runConfigFromUpgrades, type Slots } from '../game';
import { BOTS } from './bots';
import { expectedStage } from './project';
import { playRun } from './play';

describe('bot projection', () => {
  it('matches the sum of actual seconds for a deterministic build', () => {
    const config = { ...runConfigFromUpgrades(NO_UPGRADES), headStartSeconds: 2 };
    const slots: Slots = [core('converter', 2), core('capacitor'), core('accelerator'), core('echo'), core('battery'), core('thorium')];
    const rng = createRng(1);
    let sum = 0;
    for (let t = 1; t <= 20; t++) {
      const b = computeBreakdown({ slots, startingBase: 2, t, stage: 7, perks: [], mastery: config.mastery, critStacks: 0 });
      if (t === 1) sum += (2 + 4) * b.rate;
      sum += resolveTick(b, rng).amount;
    }
    expect(expectedStage({ slots, config, perks: [] }, 7)).toBeCloseTo(sum);
  });
});

describe('bots', () => {
  it('every bot plays complete, legal runs with and without research', () => {
    for (const bot of BOTS)
      for (const ups of [NO_UPGRADES, MAX_UPGRADES]) {
        const r = playRun(bot, ups, 1234);
        expect(r.cycleReached).toBeGreaterThanOrEqual(3);
        expect(Number.isFinite(r.overkill)).toBe(true);
      }
  });
});
