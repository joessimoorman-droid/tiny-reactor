import { describe, expect, it } from 'vitest';
import { formatMult, formatNumber, formatPercent, reactorIntensity } from './format';

describe('formatNumber', () => {
  it('shows small numbers plainly', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(7)).toBe('7');
    expect(formatNumber(12.34)).toBe('12.3');
    expect(formatNumber(2.0000001)).toBe('2');
    expect(formatNumber(456.7)).toBe('457');
    expect(formatNumber(999)).toBe('999');
  });

  it('uses suffixes with three significant digits', () => {
    expect(formatNumber(1000)).toBe('1K');
    expect(formatNumber(1234)).toBe('1.23K');
    expect(formatNumber(12_345)).toBe('12.3K');
    expect(formatNumber(123_456)).toBe('123K');
    expect(formatNumber(4_560_000)).toBe('4.56M');
    expect(formatNumber(7.89e9)).toBe('7.89B');
    expect(formatNumber(1e12)).toBe('1T');
    expect(formatNumber(2.5e15)).toBe('2.5Qa');
    expect(formatNumber(9.99e35)).toBe('999Dc');
  });

  it('never rounds up to 1000 of a tier', () => {
    expect(formatNumber(999.96)).toBe('1K');
    expect(formatNumber(999_950)).toBe('1M');
    expect(formatNumber(999_499)).toBe('999K');
  });

  it('switches to scientific notation beyond the last suffix', () => {
    expect(formatNumber(1e36)).toBe('1e36');
    expect(formatNumber(1.234e40)).toBe('1.23e40');
    expect(formatNumber(Number.MAX_VALUE)).toBe('1.8e308');
  });

  it('handles odd inputs', () => {
    expect(formatNumber(NaN)).toBe('0');
    expect(formatNumber(Infinity)).toBe('∞');
    expect(formatNumber(-1500)).toBe('-1.5K');
  });
});

describe('formatPercent / formatMult', () => {
  it('formats additive bonuses', () => {
    expect(formatPercent(0.6)).toBe('+60%');
    expect(formatPercent(0.15)).toBe('+15%');
    expect(formatPercent(1.26)).toBe('+126%');
    expect(formatPercent(0.06 * 19)).toBe('+114%');
  });

  it('formats multipliers', () => {
    expect(formatMult(1.5)).toBe('×1.5');
    expect(formatMult(1.96)).toBe('×1.96');
    expect(formatMult(5.832)).toBe('×5.83');
    expect(formatMult(119.07)).toBe('×119');
    expect(formatMult(4096)).toBe('×4.1K');
  });
});

describe('reactorIntensity', () => {
  it('is 0 when idle and grows on a log scale up to 1', () => {
    expect(reactorIntensity(0)).toBe(0);
    expect(reactorIntensity(NaN)).toBe(0);
    expect(reactorIntensity(2)).toBeGreaterThan(0);
    expect(reactorIntensity(100)).toBeCloseTo(Math.log10(101) / 6);
    expect(reactorIntensity(1e4)).toBeGreaterThan(reactorIntensity(100));
    expect(reactorIntensity(1e6)).toBeCloseTo(1, 3);
    expect(reactorIntensity(1e300)).toBe(1);
  });
});
