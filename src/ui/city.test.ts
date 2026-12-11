import { describe, expect, it } from 'vitest';
import { buildCity, litBuckets, LIGHT_BUCKETS } from './city';
import { shortSetLabel, townName } from './format';

describe('city skyline', () => {
  it('is deterministic per stage', () => {
    expect(buildCity(7)).toEqual(buildCity(7));
  });

  it('starts as a few houses and grows into a city with towers by stage 20', () => {
    const s1 = buildCity(1).buildings;
    expect(s1.length).toBeGreaterThanOrEqual(3);
    expect(s1.length).toBeLessThanOrEqual(8);
    expect(s1.every((b) => b.kind === 'house')).toBe(true);
    const s10 = buildCity(10).buildings;
    const s20 = buildCity(20).buildings;
    expect(s10.length).toBeGreaterThan(s1.length * 3);
    expect(s20.length).toBeGreaterThan(s10.length);
    expect(s20.filter((b) => b.kind === 'tower').length).toBeGreaterThanOrEqual(10);
    expect(buildCity(30).buildings.length).toBeGreaterThanOrEqual(s20.length);
  });

  it('never shrinks from one stage to the next', () => {
    for (let s = 1; s < 30; s++) {
      const a = buildCity(s).buildings;
      const b = buildCity(s + 1).buildings;
      for (const x of a) {
        const y = b.find((o) => o.x === x.x && o.layer === x.layer);
        expect(y, `building at ${x.x} stays at stage ${s + 1}`).toBeTruthy();
        expect(y!.h).toBeGreaterThanOrEqual(x.h - 1e-9);
      }
    }
  });

  it('keeps the window count bounded', () => {
    expect(buildCity(40).windowCount).toBeLessThan(4000);
  });

  it('maps light level to buckets', () => {
    expect(litBuckets(0)).toBe(0);
    expect(litBuckets(NaN)).toBe(0);
    expect(litBuckets(0.5)).toBe(LIGHT_BUCKETS / 2);
    expect(litBuckets(3)).toBe(LIGHT_BUCKETS);
  });
});

describe('theme labels', () => {
  it('names the settlement by stage', () => {
    expect(townName(1)).toBe('Hamlet');
    expect(townName(10)).toBe('Town');
    expect(townName(20)).toBe('Megacity');
  });
  it('labels set bonuses compactly', () => {
    expect(shortSetLabel('fission', 0.8)).toBe('+80% base');
    expect(shortSetLabel('control', 0.3)).toBe('×1.3 all');
    expect(shortSetLabel('grid', 0.12)).toBe('+12%/core');
  });
});
