import { describe, it, expect } from 'vitest';
import { fmtQAR, fmtUSD, fmtDate, todayISO } from '../format';

describe('fmtQAR', () => {
  it('formats positive amount', () => {
    expect(fmtQAR(1234.5)).toBe('QAR 1,234.50');
  });

  it('formats zero', () => {
    expect(fmtQAR(0)).toBe('QAR 0.00');
  });

  it('formats amount with no decimal', () => {
    expect(fmtQAR(500)).toBe('QAR 500.00');
  });

  it('returns dash for null', () => {
    expect(fmtQAR(null)).toBe('—');
  });

  it('returns dash for undefined', () => {
    expect(fmtQAR(undefined)).toBe('—');
  });

  it('formats large amount with thousands separator', () => {
    expect(fmtQAR(1000000)).toBe('QAR 1,000,000.00');
  });

  it('rounds to 2 decimal places', () => {
    expect(fmtQAR(10.999)).toBe('QAR 11.00');
  });
});

describe('fmtUSD', () => {
  it('formats positive USD amount', () => {
    expect(fmtUSD(99.5)).toBe('$ 99.50');
  });

  it('returns dash for null', () => {
    expect(fmtUSD(null)).toBe('—');
  });

  it('returns dash for undefined', () => {
    expect(fmtUSD(undefined)).toBe('—');
  });

  it('formats zero', () => {
    expect(fmtUSD(0)).toBe('$ 0.00');
  });
});

describe('fmtDate', () => {
  it('formats ISO date string as DD/MM/YYYY', () => {
    expect(fmtDate('2024-03-15')).toBe('15/03/2024');
  });

  it('pads single-digit day and month', () => {
    expect(fmtDate('2024-01-05')).toBe('05/01/2024');
  });

  it('returns dash for null', () => {
    expect(fmtDate(null)).toBe('—');
  });

  it('returns dash for undefined', () => {
    expect(fmtDate(undefined)).toBe('—');
  });

  it('returns dash for empty string', () => {
    expect(fmtDate('')).toBe('—');
  });
});

describe('todayISO', () => {
  it('returns a valid ISO date string (YYYY-MM-DD)', () => {
    const result = todayISO();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('matches today\'s date', () => {
    const today = new Date().toISOString().split('T')[0];
    expect(todayISO()).toBe(today);
  });
});
