/**
 * Real time → game ticks. The simulation never reads the clock: the UI measures elapsed real
 * milliseconds (e.g. per requestAnimationFrame), calls `ticksForElapsed`, then calls `tick()`
 * that many times (stopping early if the phase leaves 'running').
 */

/** One tick = one second of game time at 1x. */
export const TICK_MS = 1000;
export const SPEEDS = [1, 3] as const;
/** After the target is secured, the rest of the cycle runs this many times faster. */
export const SECURED_SPEEDUP = 4;

export interface ClockStep {
  ticks: number;
  /** Leftover real milliseconds to pass back in next frame. */
  carryMs: number;
}

/** Real milliseconds one tick takes. `speed` 0 means paused (Infinity). */
export function msPerTick(speed: number, secured: boolean): number {
  if (speed <= 0) return Infinity;
  return TICK_MS / (speed * (secured ? SECURED_SPEEDUP : 1));
}

/**
 * Converts elapsed real time into whole ticks with a carried remainder.
 * Paused (speed 0): no ticks, carry kept unchanged. `maxTicks` caps catch-up after long frames;
 * time beyond the cap is dropped.
 */
export function ticksForElapsed(
  carryMs: number,
  elapsedMs: number,
  speed: number,
  secured: boolean,
  maxTicks = 5,
): ClockStep {
  if (speed <= 0) return { ticks: 0, carryMs };
  const per = msPerTick(speed, secured);
  const total = carryMs + Math.max(0, elapsedMs);
  const ticks = Math.floor(total / per);
  if (ticks > maxTicks) return { ticks: maxTicks, carryMs: 0 };
  return { ticks, carryMs: total - ticks * per };
}
