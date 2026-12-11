import { describe, expect, it } from 'vitest';
import { NO_UPGRADES, choosePerk, endRun, finishCycle, runConfigFromUpgrades, skipOffer, startRun, type RunState, type StorageLike } from '../game';
import { OLD_RUN_KEYS, RUN_KEY, isValidRun, loadRun, storeRun } from './runStorage';

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const fresh = () => startRun(runConfigFromUpgrades(NO_UPGRADES), 42);

/** A run as v1 stored it (string slots, no version, old config). */
const V1_RUN = {
  config: { startingBase: 2, startingEnergy: 0, slotCount: 6, luckLevel: 0, rerolls: 0 },
  seed: 1,
  rngState: 1,
  phase: 'offer',
  outcome: null,
  endless: false,
  cycle: 3,
  tick: 20,
  energy: 90,
  target: 70,
  secured: true,
  converterBonus: 0,
  slots: ['generator', 'overclock', null, null, null, null],
  offer: ['generator', 'capacitor', 'echo'],
  rerollsLeft: 0,
  highestTick: 6,
  highestCycleEnergy: 90,
  history: [],
};

describe('run storage', () => {
  it('round-trips a running, offer-phase and perk-phase run', () => {
    const st = memory();
    const run = fresh();
    storeRun(run, st);
    expect(loadRun(st)).toEqual(run);
    const offer = finishCycle(run);
    expect(offer.phase).toBe('offer');
    storeRun(offer, st);
    expect(loadRun(st)).toEqual(offer);
    let s: RunState = { ...startRun(runConfigFromUpgrades(NO_UPGRADES), 1), slots: Array(6).fill({ id: 'singularity', level: 6 }) };
    while (s.phase !== 'perk') s = s.phase === 'offer' ? skipOffer(s) : finishCycle(s);
    storeRun(s, st);
    expect(loadRun(st)).toEqual(s);
    storeRun(choosePerk(s, 0), st);
    expect(loadRun(st)?.perks).toHaveLength(1);
  });

  it('clears the stored run once it is over', () => {
    const st = memory();
    storeRun(fresh(), st);
    storeRun(endRun(fresh()), st);
    expect(loadRun(st)).toBeNull();
    storeRun(null, st);
    expect(loadRun(st)).toBeNull();
  });

  it('discards an old-format (v1) run safely, under the old or the new key', () => {
    const st = memory();
    st.data.set(OLD_RUN_KEYS[0], JSON.stringify(V1_RUN));
    expect(loadRun(st)).toBeNull();
    expect(st.data.get(OLD_RUN_KEYS[0])).toBe('');
    st.data.set(RUN_KEY, JSON.stringify(V1_RUN));
    expect(isValidRun(V1_RUN)).toBe(false);
    expect(loadRun(st)).toBeNull();
  });

  it('rejects corrupt or tampered data', () => {
    const st = memory();
    st.data.set(RUN_KEY, '{not json');
    expect(loadRun(st)).toBeNull();
    expect(isValidRun({ ...fresh(), slots: [{ id: 'generator', level: 1 }, { id: 'nope', level: 1 }, null] })).toBe(false);
    expect(isValidRun({ ...fresh(), slots: [{ id: 'generator', level: 7 }, null] })).toBe(false);
    expect(isValidRun({ ...fresh(), slots: ['generator', null] })).toBe(false);
    expect(isValidRun({ ...fresh(), energy: 'lots' })).toBe(false);
    expect(isValidRun({ ...fresh(), perks: ['notAPerk'] })).toBe(false);
    expect(isValidRun({ ...fresh(), slots: [] })).toBe(false);
    expect(isValidRun(null)).toBe(false);
    expect(loadRun(null)).toBeNull();
  });
});
