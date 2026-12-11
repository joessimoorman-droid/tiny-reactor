/**
 * Run state machine. All functions are pure: they return a new RunState (JSON-serialisable)
 * and never read the clock. The UI drives `tick` on its own timer (see timing.ts).
 * "Cycle" in identifiers = "stage" in the game's text.
 *
 * Phases:
 *  - 'running'  a stage is in progress; call `tick` until it ends.
 *  - 'offer'    stage cleared; `chooseOffer` / `skipOffer` (and `rerollOffer`) resolve the core pick.
 *  - 'perk'     after the core pick on every 4th stage: `choosePerk` starts the next stage.
 *  - 'victory'  stage 20 cleared; `enterEndless` (offer → perk → stage 21+) or `endRun`.
 *  - 'over'     run ended (defeat, endless failure, or abandoned). `outcome` says how.
 */
import { CORES, MAX_CORE_LEVEL, clampLevel, emptySlotCount, type CoreId, type InstalledCore, type Slots } from './cores';
import { corePool, generateOffer, OFFER_SIZE } from './offers';
import { PERK_EVERY, PERK_RULES, generatePerkOffer, type PerkId } from './perks';
import {
  TICKS_PER_CYCLE,
  analyzeBuild,
  computeBreakdown,
  resolveTick,
  safeNumber,
  stageStartRate,
  type BuildInfo,
  type ProductionBreakdown,
  type ProductionContext,
} from './production';
import type { RunConfig, RunSummary } from './progression';
import { createRng } from './rng';

export const MAIN_CYCLES = 20;
export const CYCLE_TARGETS = [
  30, 40, 50, 80, 125, 190, 280, 400, 560, 780, 1050, 1400, 1850, 2400, 3100, 3900, 4900, 6100, 7600, 9500,
];
export const ENDLESS_GROWTH = 1.4;
export const RUN_STATE_VERSION = 2;

export function cycleTarget(cycle: number): number {
  if (cycle <= MAIN_CYCLES) return CYCLE_TARGETS[Math.max(1, cycle) - 1];
  return safeNumber(CYCLE_TARGETS[MAIN_CYCLES - 1] * ENDLESS_GROWTH ** (cycle - MAIN_CYCLES));
}

export type Phase = 'running' | 'offer' | 'perk' | 'victory' | 'over';

export interface CycleRecord {
  cycle: number;
  target: number;
  energy: number;
  success: boolean;
}

export interface RunState {
  version: 2;
  config: RunConfig;
  seed: number;
  rngState: number;
  phase: Phase;
  /** Set when phase is 'over'. Endless failure counts as victory. */
  outcome: 'victory' | 'defeat' | null;
  endless: boolean;
  /** Stage number (current, or just cleared while in 'offer'/'perk'/'victory'). */
  cycle: number;
  /** Seconds completed in the current stage (0..20). */
  tick: number;
  energy: number;
  target: number;
  secured: boolean;
  /** Crits rolled so far this stage (Chain Reaction). */
  critsThisStage: number;
  slots: Slots;
  /** Current core offer while phase is 'offer'. */
  offer: CoreId[];
  /** Current perk choices while phase is 'perk'. */
  perkOffer: PerkId[];
  /** Perks owned this run, in pick order. */
  perks: PerkId[];
  /** Research rerolls left for the whole run. */
  rerollsLeft: number;
  /** Free rerolls for the current offer only (Fresh Stock). Used before `rerollsLeft`. */
  freeRerolls: number;
  highestTick: number;
  highestCycleEnergy: number;
  history: CycleRecord[];
}

export interface TickResult {
  /** Second within the stage that was just produced (1..20). */
  t: number;
  amount: number;
  /** Pulse second (pulse bonuses / Echo applied). */
  pulse: boolean;
  overpressure: boolean;
  /** Extra Echo repeats produced this second (0 = none). */
  echo: number;
  crit: boolean;
  /** Uncertainty Coil factor rolled this second (1 = none). */
  coilMult: number;
  /** True only on the second the target was first reached this stage. */
  justSecured: boolean;
  /** Set on second 20. */
  cycleEnd: 'success' | 'failure' | null;
  breakdown: ProductionBreakdown;
}

function context(s: RunState, t: number): ProductionContext {
  return {
    slots: s.slots,
    startingBase: s.config.startingBase,
    t,
    stage: s.cycle,
    perks: s.perks,
    mastery: s.config.mastery,
    critStacks: s.critsThisStage,
  };
}

/** Seconds' worth of stage-start energy: Pre-charge + Battery Banks + Warm Start. */
export function headStartSeconds(s: Pick<RunState, 'config' | 'slots' | 'perks'>, build?: BuildInfo): number {
  const b = build ?? analyzeBuild(s.slots, s.perks, s.config.mastery);
  const installed = s.slots.length - emptySlotCount(s.slots);
  const warm = s.perks.includes('warmStart') ? PERK_RULES.warmStartSecondsPerCore * installed : 0;
  return s.config.headStartSeconds + b.sums.battery + warm;
}

function beginCycle(s: RunState, cycle: number): void {
  s.phase = 'running';
  s.cycle = cycle;
  s.tick = 0;
  s.critsThisStage = 0;
  s.target = cycleTarget(cycle);
  s.offer = [];
  s.perkOffer = [];
  s.freeRerolls = 0;
  const seconds = headStartSeconds(s);
  s.energy =
    seconds > 0
      ? safeNumber(
          seconds *
            stageStartRate({ slots: s.slots, startingBase: s.config.startingBase, stage: cycle, perks: s.perks, mastery: s.config.mastery }),
        )
      : 0;
  s.secured = s.energy >= s.target;
}

export function startRun(config: RunConfig, seed: number): RunState {
  const s: RunState = {
    version: 2,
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
    critsThisStage: 0,
    slots: Array(config.slotCount).fill(null),
    offer: [],
    perkOffer: [],
    perks: [],
    rerollsLeft: config.rerolls,
    freeRerolls: 0,
    highestTick: 0,
    highestCycleEnergy: 0,
    history: [],
  };
  beginCycle(s, 1);
  return s;
}

function clone(s: RunState): RunState {
  return {
    ...s,
    slots: s.slots.map((x) => (x ? { ...x } : null)),
    offer: [...s.offer],
    perkOffer: [...s.perkOffer],
    perks: [...s.perks],
    history: [...s.history],
  };
}

/** Offer size: 3, or 4 with Wide Catalogue. */
export function offerSize(s: Pick<RunState, 'perks'>): number {
  return s.perks.includes('wideCatalogue') ? PERK_RULES.wideCatalogueSize : OFFER_SIZE;
}

/** Rolls a new core offer into `s.offer` (advances the run RNG). */
function rollOffer(s: RunState): void {
  const rng = createRng(s.rngState);
  const luck = s.config.luckLevel + (s.perks.includes('prospecting') ? PERK_RULES.prospectingLuck : 0);
  s.offer = generateOffer({ cycle: s.cycle, luckLevel: luck, slots: s.slots, pool: corePool(s.config.unlockedCores), size: offerSize(s) }, rng);
  s.rngState = rng.state;
}

/** A fresh offer after a cleared stage (Fresh Stock grants its free reroll here). */
function makeOffer(s: RunState): void {
  rollOffer(s);
  s.freeRerolls = s.perks.includes('freshStock') ? 1 : 0;
}

/** Breakdown for the next second (for UI display of energy/sec and modifiers). */
export function currentBreakdown(s: RunState): ProductionBreakdown {
  return computeBreakdown(context(s, Math.min(TICKS_PER_CYCLE, s.tick + 1)));
}

/** Advances one second of game time. Only valid while phase is 'running'. */
export function tick(state: RunState): { state: RunState; result: TickResult } {
  if (state.phase !== 'running') throw new Error(`tick() called in phase ${state.phase}`);
  const s = clone(state);
  const t = s.tick + 1;
  const breakdown = computeBreakdown(context(s, t));
  const rng = createRng(s.rngState);
  const out = resolveTick(breakdown, rng);
  s.rngState = rng.state;

  s.tick = t;
  s.energy = safeNumber(s.energy + out.amount);
  if (out.crit) s.critsThisStage++;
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
    result: {
      t,
      amount: out.amount,
      pulse: out.pulse,
      overpressure: out.overpressure,
      echo: out.echo,
      crit: out.crit,
      coilMult: out.coilMult,
      justSecured,
      cycleEnd,
      breakdown,
    },
  };
}

/** Runs the rest of the current stage (e.g. for sims or a "skip to end" button). */
export function finishCycle(state: RunState): RunState {
  let s = state;
  while (s.phase === 'running') s = tick(s).state;
  return s;
}

/** Index of the first empty slot, or -1 when all slots are full. */
export function firstEmptySlot(s: Pick<RunState, 'slots'>): number {
  return s.slots.indexOf(null);
}

/**
 * What dropping core `id` on a slot does:
 *  - 'install'  empty slot: a new copy at level 1 (2 with Prefab Cores)
 *  - 'upgrade'  same core below max level: +1 level (+2 with Rapid Prototyping, capped at 6)
 *  - 'maxed'    same core at max level: not allowed
 *  - 'replace'  a different core: it is removed and the new core installed at level 1 (2 with Prefab Cores)
 */
export type Placement = 'install' | 'upgrade' | 'replace' | 'maxed';

export function placementFor(slots: Slots, id: CoreId, slotIndex: number): Placement {
  const cur = slots[slotIndex];
  if (!cur) return 'install';
  if (cur.id !== id) return 'replace';
  return cur.level >= MAX_CORE_LEVEL ? 'maxed' : 'upgrade';
}

/** Placement for every slot for offer card `offerIndex` (for drop-target highlighting). */
export function placementOptions(s: RunState, offerIndex: number): Placement[] {
  const id = s.offer[offerIndex];
  if (!id) return [];
  return s.slots.map((_, i) => placementFor(s.slots, id, i));
}

/** Pure placement: the slots after dropping `id` on `slotIndex` with the run's perks. Throws on 'maxed'. */
export function applyPlacement(slots: Slots, id: CoreId, slotIndex: number, perks: readonly PerkId[] = []): Slots {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= slots.length) throw new Error(`Invalid slot ${slotIndex}`);
  const p = placementFor(slots, id, slotIndex);
  if (p === 'maxed') throw new Error(`${CORES[id].name} is already at max level`);
  const out = slots.map((x) => (x ? { ...x } : null));
  if (p === 'upgrade') {
    const cur = out[slotIndex] as InstalledCore;
    const step = perks.includes('rapidPrototyping') ? PERK_RULES.rapidPrototypingLevels : 1;
    cur.level = clampLevel(cur.level + step);
  } else {
    out[slotIndex] = { id, level: perks.includes('prefabCores') ? PERK_RULES.prefabLevel : 1 };
  }
  return out;
}

/** True when the core pick just resolved should be followed by a perk pick. */
function perkDue(s: RunState): boolean {
  return s.cycle % PERK_EVERY === 0 && s.config.unlockedPerks.some((p) => !s.perks.includes(p));
}

function afterOffer(s: RunState): void {
  if (perkDue(s)) {
    const rng = createRng(s.rngState);
    s.perkOffer = generatePerkOffer(s.config.unlockedPerks, s.perks, s.config.perkChoices, rng);
    s.rngState = rng.state;
    s.offer = [];
    s.freeRerolls = 0;
    s.phase = 'perk';
  } else {
    beginCycle(s, s.cycle + 1);
  }
}

/**
 * Places offer card `offerIndex` on `slotIndex` (default: first empty slot): install on an empty
 * slot, upgrade a matching core, or replace a different core (see `Placement`). Then the perk pick
 * follows (every 4th stage) or the next stage starts. Throws when slots are full and no slot is
 * given, or when the target is a max-level copy of the same core.
 */
export function chooseOffer(state: RunState, offerIndex: number, slotIndex?: number): RunState {
  if (state.phase !== 'offer') throw new Error('No offer to choose from');
  const id = state.offer[offerIndex];
  if (!id) throw new Error(`Invalid offer index ${offerIndex}`);
  const slot = slotIndex ?? firstEmptySlot(state);
  if (slot < 0) throw new Error('Slots are full: choose a slot to upgrade or replace');
  const s = clone(state);
  s.slots = applyPlacement(s.slots, id, slot, s.perks);
  afterOffer(s);
  return s;
}

/** Declines the offer. */
export function skipOffer(state: RunState): RunState {
  if (state.phase !== 'offer') throw new Error('No offer to skip');
  const s = clone(state);
  afterOffer(s);
  return s;
}

/** Takes perk `index` from the perk choices and starts the next stage. */
export function choosePerk(state: RunState, index: number): RunState {
  if (state.phase !== 'perk') throw new Error('No perk to choose');
  const id = state.perkOffer[index];
  if (!id) throw new Error(`Invalid perk index ${index}`);
  const s = clone(state);
  s.perks.push(id);
  if (id === 'expansionBay') s.slots.push(null);
  beginCycle(s, s.cycle + 1);
  return s;
}

export function canReroll(s: RunState): boolean {
  return s.phase === 'offer' && s.freeRerolls + s.rerollsLeft > 0;
}

/** Replaces the whole offer (uses a free Fresh Stock reroll first, then a research reroll). */
export function rerollOffer(state: RunState): RunState {
  if (!canReroll(state)) throw new Error('No reroll available');
  const s = clone(state);
  const useFree = s.freeRerolls > 0;
  rollOffer(s);
  if (useFree) s.freeRerolls--;
  else s.rerollsLeft--;
  return s;
}

/** From the victory screen: continue into endless mode (an offer and a perk pick come first). */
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
