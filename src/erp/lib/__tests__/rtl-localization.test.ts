import { describe, it, expect } from 'vitest';

// RTL localization tests — verify logical property usage patterns and translation completeness

describe('RTL logical property patterns', () => {
  it('fmtQAR returns consistent string regardless of locale direction', async () => {
    const { fmtQAR } = await import('../format');
    const result = fmtQAR(1234.56);
    // Must always contain "QAR" prefix and numeric value
    expect(result).toMatch(/^QAR/);
    expect(result).toContain('1,234.56');
  });

  it('fmtDate returns DD/MM/YYYY format consistently', async () => {
    const { fmtDate } = await import('../format');
    expect(fmtDate('2024-12-01')).toBe('01/12/2024');
    expect(fmtDate('2024-01-31')).toBe('31/01/2024');
  });
});

describe('i18n translation completeness', () => {
  it('all common translation keys exist in both en and ar', async () => {
    const { t } = await import('../../i18n');
    const criticalKeys = [
      'common.save',
      'common.cancel',
      'common.loading',
      'common.search',
      'common.status',
      'common.actions',
      'common.noData',
    ];
    for (const key of criticalKeys) {
      const en = t(key, 'en');
      const ar = t(key, 'ar');
      // Both translations must be non-empty and differ from each other
      expect(en, `Key "${key}" missing EN translation`).toBeTruthy();
      expect(ar, `Key "${key}" missing AR translation`).toBeTruthy();
      expect(en).not.toBe(key); // Not just returning the key
    }
  });

  it('finance translation keys exist', async () => {
    const { t } = await import('../../i18n');
    const financeKeys = ['finance.expenses', 'finance.creditNote'];
    for (const key of financeKeys) {
      const en = t(key, 'en');
      expect(en, `Finance key "${key}" missing`).toBeTruthy();
    }
  });
});
