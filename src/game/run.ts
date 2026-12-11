/**
 * Run state machine. All functions are pure: they return a new RunState (JSON-serialisable)
 * and never read the clock. The UI drives `tick` on its own timer (see timing.ts).
 *
 * Phases:
 *  - 'running'  a cycle is in progress; call `tick` until it ends.
 *  - 'offer'    cycle cleared; `chooseOffer` / `skipOffer` / `rerollOffer` starts the next cycle.
 *  - 'victory'  cycle 10 cleared; `enterEndless` (offer, then cycle 11+) or finish with `runSummary`.
 *  - 'over'     run ended (defeat, endless failure, or abandoned). `outcome` says how.
 */
import { BALANCE, countModules, type ModuleId, type Slots } from './modules';
import { generateOffer } from './offers';
import { TICKS_PER_CYCLE, computeBreakdown, resolveTick, safeNumber, type ProductionBreakdown } from './production';
import type { RunConfig, RunSummary } from './progression';
import { createRng } from './rng';

export const MAIN_CYCLES = 10;
export const CYCLE_TARGETS = [30, 40, 70, 110, 170, 260, 380, 560, 820, 1200];
export const ENDLESS_GROWTH = 1.4;

export function cycleTarget(cycle: number): number {
  if (cycle <= MAIN_CYCLES) return CYCLE_TARGETS[Math.max(1, cycle) - 1];
  return safeNumber(CYCLE_TARGETS[MAIN_CYCLES - 1] * ENDLESS_GROWTH ** (cycle - MAIN_CYCLES));
}

export type Phase = 'running' | 'offer' | 'victory' | 'over';

export interface CycleRecord {
  cycle: number;
  target: number;
  energy: number;
  success: boolean;
}

export interface RunState {
  config: RunConfig;
  seed: number;
  rngState: number;
  phase: Phase;
  /** Set when phase is 'over'. Endless failure counts as victory. */
  outcome: 'victory' | 'defeat' | null;
  endless: boolean;
  cycle: number;
  /** Ticks completed in the current cycle (0..20). */
  tick: number;
  energy: number;
  target: number;
  secured: boolean;
  converterBonus: number;
  slots: Slots;
  /** Current offer while phase is 'offer'. */
  offer: ModuleId[];
  rerollsLeft: number;
  highestTick: number;
  highestCycleEnergy: number;
  history: CycleRecord[];
}

export interface TickResult {
  /** Tick index within the cycle that was just produced (1..20). */
  t: number;
  amount: number;
  capacitor: boolean;
  /** Extra Echo copies produced this tick (0 = none). */
  echo: number;
  crit: boolean;
  /** True only on the tick the target was first reached this cycle. */
  justSecured: boolean;
  /** Set on tick 20. */
  cycleEnd: 'success' | 'failure' | null;
  breakdown: ProductionBreakdown;
}

function cycleStartEnergy(config: RunConfig, slots: Slots): number {
  return config.startingEnergy + BALANCE.batteryEnergy * countModules(slots).battery;
}

function beginCycle(s: RunState, cycle: number): void {
  s.phase = 'running';
  s.cycle = cycle;
  s.tick = 0;
  s.converterBonus = 0;
  s.target = cycleTarget(cycle);
  s.energy = cycleStartEnergy(s.config, s.slots);
  s.secured = false;
  s.offer = [];
}

export function startRun(config: RunConfig, seed: number): RunState {
  const s: RunState = {
    config,
    seed,
    rngState: seed >>> 0,
    phase: 'running',
    outcome: null,
    endless: false,
    cycle: 1,
    tick: 0,
    energy: 0,
    target: 0,
    secured: false,
    converterBonus: 0,
    slots: Array(config.slotCount).fill(null),
    offer: [],
    rerollsLeft: config.rerolls,
    highestTick: 0,
    highestCycleEnergy: 0,
    history: [],
  };
  beginCycle(s, 1);
  return s;
}

function clone(s: RunState): RunState {
  return { ...s, slots: [...s.slots], offer: [...s.offer], history: [...s.history] };
}

function makeOffer(s: RunState): void {
  const rng = createRng(s.rngState);
  s.offer = generateOffer(s.cycle, s.config.luckLevel, s.slots, rng);
  s.rngState = rng.state;
}

/** Breakdown for the next tick (for UI display of energy/sec and modifiers). */
export function currentBreakdown(s: RunState): ProductionBreakdown {
  const t = Math.min(TICKS_PER_CYCLE, s.tick + 1);
  return computeBreakdown({ slots: s.slots, startingBase: s.config.startingBase, converterBonus: s.converterBonus, t });
}

/** Advances one second of game time. Only valid while phase is 'running'. */
export function tick(state: RunState): { state: RunState; result: TickResult } {
  if (state.phase !== 'running') throw new Error(`tick() called in phase ${state.phase}`);
  const s = clone(state);
  const t = s.tick + 1;
  const counts = countModules(s.slots);
  const breakdown = computeBreakdown(
    { slots: s.slots, startingBase: s.config.startingBase, converterBonus: s.converterBonus, t },
    counts,
  );
  const rng = createRng(s.rngState);
  const out = resolveTick(breakdown, rng);
  s.rngState = rng.state;

  s.tick = t;
  s.energy = safeNumber(s.energy + out.amount);
  s.converterBonus += BALANCE.converterPerTick * counts.converter;
  s.highestTick = Math.max(s.highestTick, out.amount);
  const justSecured = !s.secured && s.energy >= s.target;
  if (justSecured) s.secured = true;

  let cycleEnd: TickResult['cycleEnd'] = null;
  if (t >= TICKS_PER_CYCLE) {
    const success = s.energy >= s.target;
    cycleEnd = success ? 'success' : 'failure';
    s.highestCycleEnergy = Math.max(s.highestCycleEnergy, s.energy);
    s.history.push({ cycle: s.cycle, target: s.target, energy: s.energy, success });
    if (!success) {
      s.phase = 'over';
      s.outcome = s.endless ? 'victory' : 'defeat';
    } else if (s.cycle === MAIN_CYCLES && !s.endless) {
      s.phase = 'victory';
    } else {
      s.phase = 'offer';
      makeOffer(s);
    }
  }

  return {
    state: s,
    result: { t, amount: out.amount, capacitor: out.capacitor, echo: out.echo, crit: out.crit, justSecured, cycleEnd, breakdown },
  };
}

/** Runs the rest of the current cycle (e.g. for sims or a "skip to end" button). */
export function finishCycle(state: RunState): RunState {
  let s = state;
  while (s.phase === 'running') s = tick(s).state;
  return s;
}

/** Index of the first empty slot, or -1 when all slots are full. */
export function firstEmptySlot(s: RunState): number {
  return s.slots.indexOf(null);
}

/**
 * Installs offer card `offerIndex` into `slotIndex` (default: first empty slot) and starts the
 * next cycle. If `slotIndex` holds a module, that module is replaced. When slots are full a
 * `slotIndex` is required (the UI asks which slot to replace).
 */
export function chooseOffer(state: RunState, offerIndex: number, slotIndex?: number): RunState {
  if (state.phase !== 'offer') throw new Error('No offer to choose from');
  const id = state.offer[offerIndex];
  if (!id) throw new Error(`Invalid offer index ${offerIndex}`);
  const slot = slotIndex ?? firstEmptySlot(state);
  if (slot < 0 || slot >= state.slots.length) throw new Error('Slots are full: choose a slot to replace');
  const s = clone(state);
  s.slots[slot] = id;
  beginCycle(s, s.cycle + 1);
  return s;
}

/** Declines the offer and starts the next cycle. */
export function skipOffer(state: RunState): RunState {
  if (state.phase !== 'offer') throw new Error('No offer to skip');
  const s = clone(state);
  beginCycle(s, s.cycle + 1);
  return s;
}

export function canReroll(s: RunState): boolean {
  return s.phase === 'offer' && s.rerollsLeft > 0;
}

/** Replaces the whole offer (uses one free reroll). */
export function rerollOffer(state: RunState): RunState {
  if (!canReroll(state)) throw new Error('No reroll available');
  const s = clone(state);
  s.rerollsLeft--;
  makeOffer(s);
  return s;
}

/** From the victory screen: continue into endless mode (an offer comes first). */
export function enterEndless(state: RunState): RunState {
  if (state.phase !== 'victory') throw new Error('Endless mode is only available after victory');
  const s = clone(state);
  s.endless = true;
  s.phase = 'offer';
  makeOffer(s);
  return s;
}

/** Ends the run now (confirmed abandon, or "New run" from the victory screen). */
export function endRun(state: RunState): RunState {
  if (state.phase === 'over') return state;
  const s = clone(state);
  s.outcome = state.phase === 'victory' || s.endless ? 'victory' : 'defeat';
  s.phase = 'over';
  return s;
}

/** Summary for progression (`recordRun`). Valid once phase is 'over'. */
export function runSummary(s: RunState): RunSummary {
  const cleared = s.history.filter((h) => h.success);
  return {
    victory: s.outcome === 'victory',
    cyclesCleared: cleared.filter((h) => h.cycle <= MAIN_CYCLES).length,
    endlessCleared: cleared.filter((h) => h.cycle > MAIN_CYCLES).length,
    cycleReached: s.cycle,
    highestTick: s.highestTick,
    highestCycleEnergy: s.highestCycleEnergy,
  };
}
