import { formatMoney, toChartNumber } from './money';
import { vi, describe, it, expect } from 'vitest';

describe('formatMoney', () => {
  it('formats positive amount with INR currency', () => {
    const result = formatMoney('450.75');
    expect(result).toContain('450.75');
    expect(result).toContain('₹');
  });

  it('formats zero amount', () => {
    const result = formatMoney('0.00');
    expect(result).toContain('0.00');
    expect(result).toContain('₹');
  });

  it('formats negative amount', () => {
    const result = formatMoney('-50.00');
    expect(result).toContain('50.00');
    expect(result).toContain('₹');
    // Should show negative sign
    expect(result).toMatch(/[-−]/);
  });

  it('handles invalid input gracefully', () => {
    const result = formatMoney('invalid');
    expect(result).toContain('0.00');
  });

  it('handles empty string', () => {
    const result = formatMoney('');
    expect(result).toContain('0.00');
  });

  it('uses custom currency and locale', () => {
    const result = formatMoney('100.00', 'USD', 'en-US');
    expect(result).toContain('100.00');
    expect(result).toContain('$');
  });
});

describe('toChartNumber', () => {
  it('converts valid string to number', () => {
    expect(toChartNumber('450.75')).toBe(450.75);
  });

  it('converts zero', () => {
    expect(toChartNumber('0.00')).toBe(0);
  });

  it('converts negative', () => {
    expect(toChartNumber('-50.00')).toBe(-50);
  });

  it('returns 0 for invalid input', () => {
    expect(toChartNumber('invalid')).toBe(0);
  });

  it('returns 0 for empty string', () => {
    expect(toChartNumber('')).toBe(0);
  });

  it('returns 0 for NaN', () => {
    expect(toChartNumber('NaN')).toBe(0);
  });
});
