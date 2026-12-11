/** Pure display helpers for the UI (number formatting, reactor intensity). */

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

/**
 * Compact number: 12, 12.5, 999, 1.23K, 45.6M, 789B … up to Dc (1e33), scientific beyond.
 * Keeps three significant digits above 1000; never returns "1000K".
 */
export function formatNumber(n: number): string {
  if (Number.isNaN(n)) return '0';
  if (!Number.isFinite(n)) return n < 0 ? '-∞' : '∞';
  if (n < 0) return `-${formatNumber(-n)}`;
  if (n < 1000) {
    if (Number.isInteger(n)) return String(n);
    const r = n < 100 ? Math.round(n * 10) / 10 : Math.round(n);
    return r >= 1000 ? formatNumber(1000) : String(r);
  }
  let tier = Math.floor(Math.log10(n) / 3);
  let m = n / 10 ** (tier * 3);
  // Rounding can push the mantissa to 1000 (e.g. 999,950 → "1000K"): move up a tier.
  if (Number(m.toPrecision(3)) >= 1000) {
    tier++;
    m = n / 10 ** (tier * 3);
  }
  if (m < 1) m = 1; // float error right at a tier boundary
  if (tier >= SUFFIXES.length) return formatScientific(n);
  return `${trimZeros(m.toPrecision(3))}${SUFFIXES[tier]}`;
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

function formatScientific(n: number): string {
  const [mant, exp] = n.toExponential(2).split('e');
  return `${trimZeros(mant)}e${exp.replace('+', '')}`;
}

/** Additive bonus fraction → "+60%" (compact for huge values). */
export function formatPercent(fraction: number): string {
  return `+${formatNumber(Math.round(fraction * 1000) / 10)}%`;
}

/** Multiplier factor → "×1.5", "×5.83", "×119". */
export function formatMult(x: number): string {
  if (x >= 1000) return `×${formatNumber(x)}`;
  const r = x >= 100 ? Math.round(x) : Math.round(x * 100) / 100;
  return `×${r}`;
}

/**
 * Reactor visual intensity in [0, 1] from energy/sec on a log scale:
 * 2/s (bare reactor) ≈ 0.05, 100/s ≈ 0.33, 10K/s ≈ 0.67, ≥ 1M/s = 1.
 */
export function reactorIntensity(rate: number): number {
  if (!(rate > 0)) return 0;
  return Math.min(1, Math.max(0, Math.log10(1 + rate) / 6));
}

/** Flavour name for the settlement the reactor powers at a stage (grows with the run). */
export function townName(stage: number): string {
  if (stage <= 3) return 'Hamlet';
  if (stage <= 7) return 'Village';
  if (stage <= 11) return 'Town';
  if (stage <= 15) return 'City';
  if (stage <= 19) return 'Metropolis';
  return 'Megacity';
}

/** Compact label for an active set bonus value (current state, for the set panel). */
export function shortSetLabel(category: 'fission' | 'control' | 'pulse' | 'grid' | 'exotic', value: number): string {
  const pct = (x: number) => `+${formatNumber(Math.round(x * 1000) / 10)}%`;
  switch (category) {
    case 'fission':
      return `${pct(value)} base`;
    case 'control':
      return `${formatMult(1 + value)} all`;
    case 'pulse':
      return `${formatMult(1 + value)} pulse`;
    case 'grid':
      return `${pct(value)}/core`;
    case 'exotic':
      return `${pct(value)} crit`;
  }
}
