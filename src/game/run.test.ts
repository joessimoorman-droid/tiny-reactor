import { describe, expect, it } from 'vitest';
import { MAX_CORE_LEVEL, core, coreValue, type CoreId, type Slots } from './cores';
import { PERK_IDS, type PerkId } from './perks';
import { MAX_UPGRADES, NO_UPGRADES, runConfigFromUpgrades, type RunConfig } from './progression';
import {
  CYCLE_TARGETS,
  MAIN_CYCLES,
  applyPlacement,
  canReroll,
  choosePerk,
  chooseOffer,
  currentBreakdown,
  cycleTarget,
  endRun,
  enterEndless,
  finishCycle,
  placementFor,
  placementOptions,
  rerollOffer,
  runSummary,
  skipOffer,
  startRun,
  tick,
  type RunState,
} from './run';

const config: RunConfig = runConfigFromUpgrades(NO_UPGRADES);
const withSlots = (s: RunState, ids: (CoreId | null)[]): RunState => ({ ...s, slots: ids.map((id) => (id ? core(id) : null)) });
const SUPER: CoreId[] = ['singularity', 'singularity', 'singularity', 'singularity', 'singularity', 'singularity'];
const strong = (seed = 1, cfg = config): RunState => ({ ...startRun(cfg, seed), slots: SUPER.map((id) => core(id, MAX_CORE_LEVEL)) });

/** Plays stages, skipping every offer and taking the first perk, until the run leaves those phases. */
function skipThrough(s: RunState, stopAt = Infinity): RunState {
  for (;;) {
    s = finishCycle(s);
    if (s.cycle >= stopAt && s.phase !== 'running') return s;
    if (s.phase === 'offer') s = skipOffer(s);
    else if (s.phase === 'perk') s = choosePerk(s, 0);
    else return s;
  }
}

/** Advances to the 'offer' phase after clearing `stage`. */
function toOfferAfter(stage: number, s: RunState = strong()): RunState {
  for (;;) {
    s = finishCycle(s);
    if (s.phase === 'offer' && s.cycle === stage) return s;
    if (s.phase === 'offer') s = skipOffer(s);
    else if (s.phase === 'perk') s = choosePerk(s, 0);
    else throw new Error(`unexpected phase ${s.phase}`);
  }
}

describe('targets', () => {
  it('20 increasing stage targets, then ×1.4 per endless stage', () => {
    expect(MAIN_CYCLES).toBe(20);
    expect(CYCLE_TARGETS).toHaveLength(20);
    expect(cycleTarget(1)).toBe(30);
    expect(cycleTarget(2)).toBe(40);
    for (let c = 2; c <= 20; c++) expect(cycleTarget(c)).toBeGreaterThan(cycleTarget(c - 1));
    expect(cycleTarget(21)).toBeCloseTo(CYCLE_TARGETS[19] * 1.4);
    expect(cycleTarget(23)).toBeCloseTo(CYCLE_TARGETS[19] * 1.4 ** 3);
  });

  it('stays finite far into endless', () => {
    expect(cycleTarget(5000)).toBe(Number.MAX_VALUE);
  });
});

describe('ticking', () => {
  it('starts stage 1 with an empty reactor and produces 2 per second', () => {
    const s = startRun(config, 1);
    expect(s).toMatchObject({ version: 2, phase: 'running', cycle: 1, tick: 0, energy: 0, target: 30, secured: false, perks: [] });
    expect(s.slots).toEqual(Array(6).fill(null));
    expect(currentBreakdown(s).rate).toBe(2);
    const { state, result } = tick(s);
    expect(result).toMatchObject({ t: 1, amount: 2, crit: false, pulse: false, echo: 0, coilMult: 1, cycleEnd: null });
    expect(state.energy).toBe(2);
    expect(s.energy).toBe(0); // input not mutated
  });

  it('flags the securing second once and keeps running to second 20', () => {
    let s = startRun(config, 1);
    const secured: number[] = [];
    for (let i = 0; i < 20; i++) {
      const r = tick(s);
      s = r.state;
      if (r.result.justSecured) secured.push(r.result.t);
    }
    expect(secured).toEqual([15]);
    expect(s.phase).toBe('offer');
    expect(s.history[0]).toEqual({ cycle: 1, target: 30, energy: 40, success: true });
    expect(s.offer).toHaveLength(3);
  });

  it('throws when ticking outside a running stage', () => {
    expect(() => tick(finishCycle(startRun(config, 1)))).toThrow();
  });

  it('Breeder Rod growth is derived from the second and resets each stage', () => {
    let s = withSlots(startRun(config, 1), ['converter', null, null, null, null, null]);
    s = tick(tick(s).state).state;
    expect(currentBreakdown(s).base).toBeCloseTo(2.4);
    s = skipOffer(finishCycle(s));
    expect(currentBreakdown(s).base).toBe(2);
  });

  it('stage-start energy: Pre-charge seconds, Battery Bank seconds and Warm Start', () => {
    const pre = startRun({ ...config, headStartSeconds: 3 }, 1);
    expect(pre.energy).toBe(6); // 3 s × 2/s
    let s = withSlots(finishCycle(startRun(config, 1)), ['battery', null, null, null, null, null]);
    s = skipOffer(s);
    expect(s.energy).toBe(4 * 2);
    let w = withSlots(finishCycle(startRun(config, 1)), ['battery', 'controlRods', null, null, null, null]);
    w = skipOffer({ ...w, perks: ['warmStart'] });
    expect(w.energy).toBeCloseTo((4 + 0.5 * 2) * 2 * (1 + coreValue('controlRods', 1)));
  });

  it('Chain Reaction stacks count crits and reset each stage', () => {
    let s = withSlots(startRun(config, 3), ['critical', 'critical', 'critical', 'chain', null, null]);
    s = finishCycle(s);
    expect(s.history[0].success).toBe(true);
    const crits = s.critsThisStage;
    expect(crits).toBeGreaterThan(0);
    s = skipOffer(s);
    expect(s.critsThisStage).toBe(0);
  });

  it('is deterministic for a seed', () => {
    const play = (seed: number) => {
      let s = withSlots(startRun(config, seed), ['critical', 'coil', 'critical', null, null, null]);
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

describe('placement: install, upgrade, replace, max level', () => {
  const base: Slots = [core('generator', 2), core('overclock', MAX_CORE_LEVEL), null, null, null, null];

  it('placementFor classifies every slot', () => {
    expect(placementFor(base, 'generator', 0)).toBe('upgrade');
    expect(placementFor(base, 'generator', 1)).toBe('replace');
    expect(placementFor(base, 'generator', 2)).toBe('install');
    expect(placementFor(base, 'overclock', 1)).toBe('maxed');
  });

  it('applyPlacement upgrades by one level, installs at level 1, replaces with level 1', () => {
    expect(applyPlacement(base, 'generator', 0)[0]).toEqual({ id: 'generator', level: 3 });
    expect(applyPlacement(base, 'generator', 2)[2]).toEqual({ id: 'generator', level: 1 });
    expect(applyPlacement(base, 'generator', 1)[1]).toEqual({ id: 'generator', level: 1 });
    expect(() => applyPlacement(base, 'overclock', 1)).toThrow(/max level/);
    expect(() => applyPlacement(base, 'generator', 9)).toThrow();
    expect(base[0]).toEqual({ id: 'generator', level: 2 }); // input not mutated
  });

  it('a core can be upgraded exactly 5 times', () => {
    let slots: Slots = [core('capacitor'), null];
    for (let i = 0; i < 5; i++) slots = applyPlacement(slots, 'capacitor', 0);
    expect(slots[0]).toEqual({ id: 'capacitor', level: 6 });
    expect(placementFor(slots, 'capacitor', 0)).toBe('maxed');
  });

  it('Rapid Prototyping upgrades by two (capped), Prefab Cores installs at level 2', () => {
    expect(applyPlacement(base, 'generator', 0, ['rapidPrototyping'])[0]?.level).toBe(4);
    const nearMax: Slots = [core('generator', 5)];
    expect(applyPlacement(nearMax, 'generator', 0, ['rapidPrototyping'])[0]?.level).toBe(6);
    expect(applyPlacement(base, 'echo', 3, ['prefabCores'])[3]).toEqual({ id: 'echo', level: 2 });
    expect(applyPlacement(base, 'echo', 0, ['prefabCores'])[0]).toEqual({ id: 'echo', level: 2 });
  });

  it('chooseOffer installs into the first empty slot by default and starts the next stage', () => {
    const s = finishCycle(startRun(config, 3));
    const next = chooseOffer(s, 1);
    expect(next.slots[0]).toEqual({ id: s.offer[1], level: 1 });
    expect(next).toMatchObject({ phase: 'running', cycle: 2, tick: 0, target: 40, offer: [] });
  });

  it('chooseOffer onto a matching core upgrades it instead of using a slot', () => {
    const s = finishCycle(startRun(config, 3));
    const id = s.offer[0];
    const pre = { ...s, slots: [core(id), null, null, null, null, null] };
    const next = chooseOffer(pre, 0, 0);
    expect(next.slots[0]).toEqual({ id, level: 2 });
    expect(next.slots.filter(Boolean)).toHaveLength(1);
    // Dropping on an empty slot installs a separate copy.
    const copy = chooseOffer(pre, 0, 1);
    expect(copy.slots[1]).toEqual({ id, level: 1 });
    expect(copy.slots[0]).toEqual({ id, level: 1 });
    expect(placementOptions(pre, 0)).toEqual(['upgrade', 'install', 'install', 'install', 'install', 'install']);
  });

  it('when slots are full a slot is required; a different core is replaced; a maxed copy is refused', () => {
    const s = finishCycle(startRun(config, 5));
    const id = s.offer[0];
    const other: CoreId = id === 'generator' ? 'superconductor' : 'generator';
    const full = { ...s, slots: [core(id, 6), core(other), core(other), core(other), core(other), core(other)] };
    expect(() => chooseOffer(full, 0)).toThrow(/full/);
    expect(chooseOffer(full, 0, 2).slots[2]).toEqual({ id, level: 1 });
    expect(() => chooseOffer(full, 0, 0)).toThrow(/max level/);
  });

  it('skip keeps slots and advances; invalid choices throw', () => {
    const s = finishCycle(startRun(config, 3));
    expect(skipOffer(s).cycle).toBe(2);
    expect(() => chooseOffer(s, 5)).toThrow();
    expect(() => chooseOffer(startRun(config, 3), 0)).toThrow();
    expect(() => skipOffer(startRun(config, 3))).toThrow();
  });
});

describe('rerolls', () => {
  it('research rerolls last the whole run', () => {
    const none = finishCycle(startRun(config, 11));
    expect(canReroll(none)).toBe(false);
    expect(() => rerollOffer(none)).toThrow();
    let s = finishCycle(startRun({ ...config, rerolls: 1 }, 11));
    expect(canReroll(s)).toBe(true);
    s = rerollOffer(s);
    expect(s.rerollsLeft).toBe(0);
    expect(s.offer).toHaveLength(3);
    s = finishCycle(skipOffer(s));
    expect(canReroll(s)).toBe(false);
  });

  it('Fresh Stock gives one free reroll on every offer, used before research rerolls', () => {
    let s = finishCycle({ ...startRun({ ...config, rerolls: 1 }, 11), perks: ['freshStock'] as PerkId[] });
    expect(s.freeRerolls).toBe(1);
    s = rerollOffer(s);
    expect(s).toMatchObject({ freeRerolls: 0, rerollsLeft: 1 });
    s = finishCycle(skipOffer(s));
    expect(s.freeRerolls).toBe(1);
  });
});

describe('perks', () => {
  it('perk pick follows the core pick after stages 4, 8, 12 and 16 only', () => {
    let s = strong();
    const perkAfter: number[] = [];
    for (;;) {
      s = finishCycle(s);
      if (s.phase !== 'offer') break;
      s = skipOffer(s);
      if (s.phase === 'perk') {
        perkAfter.push(s.cycle);
        expect(s.perkOffer).toHaveLength(3);
        expect(new Set(s.perkOffer).size).toBe(3);
        s = choosePerk(s, 0);
      }
    }
    expect(s.phase).toBe('victory');
    expect(perkAfter).toEqual([4, 8, 12, 16]);
    expect(s.perks).toHaveLength(4);
  });

  it('choosing a perk stores it and starts the next stage; perks are never offered twice', () => {
    let s = skipOffer(toOfferAfter(4));
    expect(s.phase).toBe('perk');
    const picked = s.perkOffer[1];
    s = choosePerk(s, 1);
    expect(s.perks).toEqual([picked]);
    expect(s).toMatchObject({ phase: 'running', cycle: 5, perkOffer: [] });
    s = skipOffer(toOfferAfter(8, s));
    expect(s.perkOffer).not.toContain(picked);
    expect(() => choosePerk(s, 7)).toThrow();
    expect(() => choosePerk(startRun(config, 1), 0)).toThrow();
  });

  it('a chosen core also leads into the perk pick', () => {
    const s = chooseOffer(toOfferAfter(4), 0, 0);
    expect(s.phase).toBe('perk');
  });

  it('only unlocked perks are offered; research raises choices to 4', () => {
    const basic = runConfigFromUpgrades(NO_UPGRADES);
    for (let seed = 0; seed < 40; seed++) {
      const s = skipOffer(toOfferAfter(4, strong(seed, basic)));
      for (const p of s.perkOffer) expect(basic.unlockedPerks).toContain(p);
    }
    const maxed = runConfigFromUpgrades(MAX_UPGRADES);
    expect(maxed.unlockedPerks).toEqual(PERK_IDS);
    const s = skipOffer(toOfferAfter(4, strong(1, maxed)));
    expect(s.perkOffer).toHaveLength(4);
  });

  it('Expansion Bay adds a slot immediately', () => {
    const s = skipOffer(toOfferAfter(4, strong(1, runConfigFromUpgrades(MAX_UPGRADES))));
    const p = { ...s, perkOffer: ['expansionBay'] as PerkId[] };
    const next = choosePerk(p, 0);
    expect(next.slots).toHaveLength(s.slots.length + 1);
    expect(next.slots[next.slots.length - 1]).toBeNull();
  });

  it('Wide Catalogue shows 4 cards', () => {
    const s = finishCycle({ ...startRun(config, 2), perks: ['wideCatalogue'] as PerkId[] });
    expect(s.offer).toHaveLength(4);
    expect(new Set(s.offer).size).toBe(4);
  });

  it('no perk phase once every unlocked perk is owned', () => {
    const cfg = { ...config, unlockedPerks: ['hotSpots'] as PerkId[] };
    let s = skipOffer(toOfferAfter(4, strong(1, cfg)));
    s = choosePerk(s, 0);
    s = skipOffer(toOfferAfter(8, s));
    expect(s.phase).toBe('running');
    expect(s.cycle).toBe(9);
  });
});

describe('run outcomes', () => {
  it('defeat: skipping everything fails stage 3', () => {
    const s = skipThrough(startRun(config, 1));
    expect(s).toMatchObject({ phase: 'over', outcome: 'defeat', cycle: 3 });
    expect(runSummary(s)).toMatchObject({ victory: false, cyclesCleared: 2, endlessCleared: 0, cycleReached: 3 });
  });

  it('victory after stage 20; endless starts with an offer and a perk, then perks every 4 stages', () => {
    let s = skipThrough(strong());
    expect(s.phase).toBe('victory');
    expect(s.cycle).toBe(20);
    expect(s.history).toHaveLength(20);
    s = enterEndless(s);
    expect(s).toMatchObject({ phase: 'offer', endless: true });
    s = skipOffer(s);
    expect(s.phase).toBe('perk');
    s = choosePerk(s, 0);
    expect(s).toMatchObject({ phase: 'running', cycle: 21 });
    expect(s.target).toBeCloseTo(cycleTarget(21));
    s = skipOffer(toOfferAfter(24, s));
    expect(s.phase).toBe('perk');
    s = skipThrough(choosePerk(s, 0));
    expect(s).toMatchObject({ phase: 'over', outcome: 'victory' });
    const sum = runSummary(s);
    expect(sum.cyclesCleared).toBe(20);
    expect(sum.endlessCleared).toBe(s.cycle - 21);
    expect(sum.highestTick).toBeGreaterThan(0);
  });

  it('endRun: abandoning is a defeat, ending from the victory screen is a victory', () => {
    expect(endRun(startRun(config, 1))).toMatchObject({ phase: 'over', outcome: 'defeat' });
    expect(endRun(skipThrough(strong()))).toMatchObject({ phase: 'over', outcome: 'victory' });
    expect(() => enterEndless(startRun(config, 1))).toThrow();
  });

  it('run state is JSON-serialisable in every phase', () => {
    const offer = finishCycle(startRun(config, 1));
    const perk = skipOffer(toOfferAfter(4));
    for (const s of [startRun(config, 1), offer, perk, skipThrough(strong())]) expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
