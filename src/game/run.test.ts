import { describe, expect, it } from 'vitest';
import type { ModuleId } from './modules';
import { NO_UPGRADES, runConfigFromUpgrades, type RunConfig } from './progression';
import {
  CYCLE_TARGETS,
  canReroll,
  chooseOffer,
  currentBreakdown,
  cycleTarget,
  endRun,
  enterEndless,
  finishCycle,
  rerollOffer,
  runSummary,
  skipOffer,
  startRun,
  tick,
  type RunState,
} from './run';

const config: RunConfig = runConfigFromUpgrades(NO_UPGRADES);
const withSlots = (s: RunState, ids: (ModuleId | null)[]): RunState => ({ ...s, slots: ids });
const SUPER: ModuleId[] = ['singularity', 'singularity', 'singularity', 'singularity', 'singularity', 'singularity'];

/** Plays cycles by skipping every offer until the run leaves `offer`/`running`. */
function skipThrough(s: RunState): RunState {
  for (;;) {
    s = finishCycle(s);
    if (s.phase !== 'offer') return s;
    s = skipOffer(s);
  }
}

describe('targets', () => {
  it('uses the table for cycles 1–10 and ×1.4 per endless cycle', () => {
    expect(CYCLE_TARGETS).toHaveLength(10);
    expect(cycleTarget(1)).toBe(30);
    expect(cycleTarget(2)).toBe(40);
    expect(cycleTarget(10)).toBe(CYCLE_TARGETS[9]);
    expect(cycleTarget(11)).toBeCloseTo(CYCLE_TARGETS[9] * 1.4);
    expect(cycleTarget(13)).toBeCloseTo(CYCLE_TARGETS[9] * 1.4 ** 3);
    for (let c = 2; c <= 10; c++) expect(cycleTarget(c)).toBeGreaterThan(cycleTarget(c - 1));
  });

  it('stays finite far into endless', () => {
    expect(Number.isFinite(cycleTarget(5000))).toBe(true);
    expect(cycleTarget(5000)).toBe(Number.MAX_VALUE);
  });
});

describe('ticking', () => {
  it('starts cycle 1 with an empty reactor and produces 2 per tick', () => {
    const s = startRun(config, 1);
    expect(s).toMatchObject({ phase: 'running', cycle: 1, tick: 0, energy: 0, target: 30, secured: false });
    expect(s.slots).toEqual(Array(6).fill(null));
    expect(currentBreakdown(s).rate).toBe(2);
    const { state, result } = tick(s);
    expect(result).toMatchObject({ t: 1, amount: 2, crit: false, capacitor: false, echo: 0, cycleEnd: null });
    expect(state.energy).toBe(2);
    expect(state.tick).toBe(1);
    expect(s.energy).toBe(0); // input not mutated
  });

  it('flags the tick that secures the target exactly once and keeps running to tick 20', () => {
    let s = startRun(config, 1);
    const secured: number[] = [];
    for (let i = 0; i < 20; i++) {
      const r = tick(s);
      s = r.state;
      if (r.result.justSecured) secured.push(r.result.t);
      if (i < 19) expect(s.phase).toBe('running');
    }
    expect(secured).toEqual([15]); // 15 × 2 = 30
    expect(s.energy).toBe(40);
    expect(s.phase).toBe('offer');
    expect(s.history[0]).toEqual({ cycle: 1, target: 30, energy: 40, success: true });
  });

  it('reports success on the last tick and creates an offer', () => {
    let s = startRun(config, 1);
    let last;
    while (s.phase === 'running') ({ state: s, result: last } = tick(s));
    expect(last!.cycleEnd).toBe('success');
    expect(s.offer).toHaveLength(3);
  });

  it('throws when ticking outside a running cycle', () => {
    const s = finishCycle(startRun(config, 1));
    expect(() => tick(s)).toThrow();
  });

  it('Converter bonus accumulates per tick and resets next cycle', () => {
    let s = withSlots(startRun(config, 1), ['converter', null, null, null, null, null]);
    s = tick(tick(s).state).state;
    expect(s.converterBonus).toBeCloseTo(0.4);
    expect(currentBreakdown(s).base).toBeCloseTo(2.4);
    s = skipOffer(finishCycle(s));
    expect(s.converterBonus).toBe(0);
  });

  it('Battery and starting energy apply at cycle start', () => {
    let s = startRun({ ...config, startingEnergy: 15 }, 1);
    expect(s.energy).toBe(15);
    s = skipOffer(withSlots(finishCycle(s), ['battery', 'battery', null, null, null, null]));
    expect(s.energy).toBe(75);
  });

  it('is deterministic for a seed', () => {
    const play = (seed: number) => {
      let s = withSlots(startRun(config, seed), ['critical', 'critical', 'critical', null, null, null]);
      const amounts: number[] = [];
      while (s.phase === 'running') {
        const r = tick(s);
        s = r.state;
        amounts.push(r.result.amount);
      }
      return { amounts, offer: s.offer };
    };
    expect(play(9)).toEqual(play(9));
    expect(play(9).amounts).not.toEqual(play(10).amounts);
  });
});

describe('offers: choose, replace, skip, reroll', () => {
  it('chosen module goes into the first empty slot and the next cycle starts', () => {
    const s = finishCycle(startRun(config, 3));
    const picked = s.offer[1];
    const next = chooseOffer(s, 1);
    expect(next.slots[0]).toBe(picked);
    expect(next).toMatchObject({ phase: 'running', cycle: 2, tick: 0, target: 40, offer: [] });
  });

  it('can place into a specific slot', () => {
    const s = finishCycle(startRun(config, 3));
    expect(chooseOffer(s, 0, 4).slots[4]).toBe(s.offer[0]);
  });

  it('requires a slot to replace when all slots are full, and replaces it', () => {
    const full: ModuleId[] = ['generator', 'generator', 'generator', 'generator', 'generator', 'superconductor'];
    const s = finishCycle(withSlots(startRun(config, 5), full));
    expect(() => chooseOffer(s, 0)).toThrow(/full/);
    const next = chooseOffer(s, 0, 2);
    expect(next.slots).toEqual(['generator', 'generator', s.offer[0], 'generator', 'generator', 'superconductor']);
  });

  it('skip keeps slots unchanged and advances', () => {
    const full: ModuleId[] = ['generator', 'generator', 'generator', 'generator', 'generator', 'superconductor'];
    const s = finishCycle(withSlots(startRun(config, 5), full));
    const next = skipOffer(s);
    expect(next.slots).toEqual(full);
    expect(next.cycle).toBe(2);
  });

  it('rejects invalid choices', () => {
    const s = finishCycle(startRun(config, 3));
    expect(() => chooseOffer(s, 5)).toThrow();
    expect(() => chooseOffer(startRun(config, 3), 0)).toThrow();
    expect(() => skipOffer(startRun(config, 3))).toThrow();
  });

  it('reroll replaces the offer once per available reroll', () => {
    const none = finishCycle(startRun(config, 11));
    expect(canReroll(none)).toBe(false);
    expect(() => rerollOffer(none)).toThrow();
    let s = finishCycle(startRun({ ...config, rerolls: 1 }, 11));
    expect(canReroll(s)).toBe(true);
    s = rerollOffer(s);
    expect(s.rerollsLeft).toBe(0);
    expect(canReroll(s)).toBe(false);
    expect(s.offer).toHaveLength(3);
    // The reroll is per run: it is not refreshed next cycle.
    s = finishCycle(skipOffer(s));
    expect(canReroll(s)).toBe(false);
  });
});

describe('run outcomes', () => {
  it('defeat: skipping everything fails cycle 3', () => {
    const s = skipThrough(startRun(config, 1));
    expect(s.phase).toBe('over');
    expect(s.outcome).toBe('defeat');
    expect(s.cycle).toBe(3);
    expect(s.history.map((h) => h.success)).toEqual([true, true, false]);
    expect(runSummary(s)).toMatchObject({ victory: false, cyclesCleared: 2, endlessCleared: 0, cycleReached: 3 });
  });

  it('victory after cycle 10, then endless until the first failure (still a victory)', () => {
    let s = skipThrough(withSlots(startRun(config, 1), SUPER));
    expect(s.phase).toBe('victory');
    expect(s.cycle).toBe(10);
    expect(s.history).toHaveLength(10);
    s = enterEndless(s);
    expect(s.phase).toBe('offer');
    expect(s.endless).toBe(true);
    s = skipOffer(s);
    expect(s.cycle).toBe(11);
    expect(s.target).toBeCloseTo(cycleTarget(11));
    s = skipThrough(s);
    expect(s.phase).toBe('over');
    expect(s.outcome).toBe('victory');
    const sum = runSummary(s);
    expect(sum.victory).toBe(true);
    expect(sum.cyclesCleared).toBe(10);
    expect(sum.endlessCleared).toBe(s.cycle - 11);
    expect(sum.highestCycleEnergy).toBeGreaterThan(0);
    expect(sum.highestTick).toBe(128);
  });

  it('endRun: abandoning is a defeat, ending from the victory screen is a victory', () => {
    const abandoned = endRun(startRun(config, 1));
    expect(abandoned).toMatchObject({ phase: 'over', outcome: 'defeat' });
    const won = endRun(skipThrough(withSlots(startRun(config, 1), SUPER)));
    expect(won).toMatchObject({ phase: 'over', outcome: 'victory' });
    expect(() => enterEndless(startRun(config, 1))).toThrow();
  });

  it('run state is JSON-serialisable', () => {
    const s = finishCycle(startRun(config, 1));
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
