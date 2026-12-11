/**
 * Seedable PRNG (mulberry32). The whole generator state is a single uint32, so it can be
 * stored inside the (JSON-serialisable) run state and the game stays deterministic.
 */
export interface Rng {
  state: number;
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [0, n). */
  int(n: number): number;
}

export function createRng(seed: number): Rng {
  const rng: Rng = {
    state: seed >>> 0,
    next() {
      rng.state = (rng.state + 0x6d2b79f5) >>> 0;
      let t = rng.state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(n: number) {
      return Math.floor(rng.next() * n);
    },
  };
  return rng;
}

/** A fresh random seed (non-deterministic; use for new runs in the UI). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}
