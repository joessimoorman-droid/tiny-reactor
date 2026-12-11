import { describe, expect, it } from 'vitest';
import { NO_UPGRADES, runConfigFromUpgrades } from './progression';
import { startRun, tick, type RunState } from './run';
import { msPerTick, SECURED_SPEEDUP, ticksForElapsed } from './timing';

describe('ticksForElapsed (pause/speed contract)', () => {
  it('1x: one tick per real second with a carried remainder', () => {
    let step = ticksForElapsed(0, 1500, 1, false);
    expect(step).toEqual({ ticks: 1, carryMs: 500 });
    step = ticksForElapsed(step.carryMs, 499, 1, false);
    expect(step).toEqual({ ticks: 0, carryMs: 999 });
    step = ticksForElapsed(step.carryMs, 1, 1, false);
    expect(step).toEqual({ ticks: 1, carryMs: 0 });
  });

  it('many small frames add up to the same tick count as one big frame', () => {
    let carry = 0;
    let ticks = 0;
    for (let i = 0; i < 600; i++) {
      const s = ticksForElapsed(carry, 1000 / 60, 3, false);
      carry = s.carryMs;
      ticks += s.ticks;
    }
    expect(ticks).toBe(30); // 10 s at 3x
  });

  it('3x speed', () => {
    expect(ticksForElapsed(0, 1000, 3, false).ticks).toBe(3);
    expect(msPerTick(3, false)).toBeCloseTo(1000 / 3);
  });

  it('paused (speed 0): no ticks and the carry is kept', () => {
    expect(ticksForElapsed(400, 10_000, 0, false)).toEqual({ ticks: 0, carryMs: 400 });
    expect(msPerTick(0, false)).toBe(Infinity);
  });

  it('after the target is secured the rest of the cycle runs 4x faster than the chosen speed', () => {
    expect(SECURED_SPEEDUP).toBe(4);
    expect(msPerTick(1, true)).toBe(250);
    expect(msPerTick(3, true)).toBeCloseTo(1000 / 12);
    expect(ticksForElapsed(0, 1000, 1, true, 100).ticks).toBe(4);
    expect(ticksForElapsed(0, 1000, 3, true, 100).ticks).toBe(12);
  });

  it('caps catch-up after a long frame and drops the excess', () => {
    expect(ticksForElapsed(0, 60_000, 1, false)).toEqual({ ticks: 5, carryMs: 0 });
    expect(ticksForElapsed(0, 60_000, 1, false, 2)).toEqual({ ticks: 2, carryMs: 0 });
  });

  it('negative elapsed time is ignored', () => {
    expect(ticksForElapsed(100, -500, 1, false)).toEqual({ ticks: 0, carryMs: 100 });
  });

  it('driving a run from a real-time loop is independent of frame rate', () => {
    const drive = (frameMs: number) => {
      let s: RunState = startRun(runConfigFromUpgrades(NO_UPGRADES), 1);
      let carry = 0;
      let elapsed = 0;
      while (s.phase === 'running') {
        const step = ticksForElapsed(carry, frameMs, 1, s.secured, 100);
        carry = step.carryMs;
        elapsed += frameMs;
        for (let i = 0; i < step.ticks && s.phase === 'running'; i++) s = tick(s).state;
      }
      return { energy: s.energy, elapsed };
    };
    const a = drive(16);
    const b = drive(100);
    expect(a.energy).toBe(b.energy);
    // Cycle 1 is secured at tick 15 (15 s), the last 5 ticks run at 4x (1.25 s).
    expect(b.elapsed).toBe(16_300);
    expect(a.elapsed).toBeGreaterThanOrEqual(16_250);
    expect(a.elapsed).toBeLessThan(16_300);
  });
});
