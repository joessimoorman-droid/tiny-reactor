import { describe, expect, it } from 'vitest';
import { NO_UPGRADES, endRun, finishCycle, runConfigFromUpgrades, startRun, type StorageLike } from '../game';
import { RUN_KEY, isValidRun, loadRun, storeRun } from './runStorage';

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const fresh = () => startRun(runConfigFromUpgrades(NO_UPGRADES), 42);

describe('run storage', () => {
  it('round-trips a running and an offer-phase run', () => {
    const st = memory();
    const run = fresh();
    storeRun(run, st);
    expect(loadRun(st)).toEqual(run);
    const offer = finishCycle(run);
    expect(offer.phase).toBe('offer');
    storeRun(offer, st);
    expect(loadRun(st)).toEqual(offer);
  });

  it('clears the stored run once it is over', () => {
    const st = memory();
    storeRun(fresh(), st);
    storeRun(endRun(fresh()), st);
    expect(loadRun(st)).toBeNull();
    storeRun(null, st);
    expect(loadRun(st)).toBeNull();
  });

  it('rejects corrupt or tampered data', () => {
    const st = memory();
    st.data.set(RUN_KEY, '{not json');
    expect(loadRun(st)).toBeNull();
    const bad = { ...fresh(), slots: ['generator', 'nope', null, null, null, null] };
    expect(isValidRun(bad)).toBe(false);
    expect(isValidRun({ ...fresh(), energy: 'lots' })).toBe(false);
    expect(isValidRun({ ...fresh(), slots: [null] })).toBe(false);
    expect(isValidRun(null)).toBe(false);
    expect(loadRun(null)).toBeNull();
  });
});
