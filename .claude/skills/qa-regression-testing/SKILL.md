---
name: qa-regression-testing
description: "Load before writing tests, running QA, or verifying a completed feature. Triggers: 'test', 'Playwright', 'E2E', 'regression', 'QA', 'vitest', 'unit test', 'integration test', 'auth test'."
metadata:
  author: carzix
  version: "1.0.0"
---

# QA and Regression Testing — CARZIX ERP

## Test Infrastructure Status (2026-12-12)

| Category | Status | Notes |
|----------|--------|-------|
| TypeScript compilation | ✅ Active | `npm run build` / `npm run type-check` |
| Vite build | ✅ Active | `npm run build` |
| Token lint (CI) | ✅ Active | `.github/workflows/ci.yml` |
| Unit tests (Vitest) | 📋 Planned | Not yet configured |
| E2E tests (Playwright) | 📋 Planned | Playwright installed, no test files yet |
| Auth/permission tests | 📋 Planned | Blocked on live Supabase |
| RLS policy tests | 📋 Planned | Blocked on live Supabase |

## Quality Gates (CI-Enforced)

Before every push, CI runs:
```bash
npm run type-check   # TypeScript compilation — MUST pass
npm run build        # Vite build — MUST pass
# Grep check: no hardcoded blue-[0-9] in src/erp/
```

**A failing CI means the feature is not ready for review.**

## Running Quality Gates Locally

```bash
cd /home/user/carzix-website

# Full quality gate (required before PR)
npm run type-check && npm run build

# Check for hardcoded blue tokens in ERP files
grep -rn 'blue-[3-9][0-9]\|blue-[1-9][0-9][0-9]' src/erp/ --include='*.tsx' --include='*.ts'
# Should return no results
```

## Writing Unit Tests (when Vitest is configured)

Unit tests live at: `src/erp/lib/__tests__/`

Priority test targets:
1. `financials.ts` — All calculation functions
2. `format.ts` — Currency and number formatting
3. Commission calculation engine (when implemented)

```typescript
// Example unit test for financials.ts
import { describe, it, expect } from 'vitest';
import { calculateARAgingBuckets } from '../financials';

describe('calculateARAgingBuckets', () => {
  it('places invoice in correct aging bucket', () => {
    const result = calculateARAgingBuckets([{ amount: 1000, dueDate: '2026-11-01' }], '2026-12-12');
    expect(result['31-60']).toBe(1000);
  });
});
```

## Writing E2E Tests (when Playwright is configured)

E2E test files live at: `e2e/`

Priority test scenarios:
1. Login flow (valid credentials, invalid credentials, session persistence)
2. Invoice creation (create, save, verify in list)
3. Payment recording (apply payment to invoice, verify AR aging update)
4. Financial report generation (verify data loads, print button, CSV export)

```typescript
// Example E2E test
import { test, expect } from '@playwright/test';

test('user can create an invoice', async ({ page }) => {
  await page.goto('/erp/sales/invoices/new');
  await page.selectOption('[data-testid="customer"]', { label: 'Test Customer' });
  await page.fill('[data-testid="amount"]', '1500.00');
  await page.click('[data-testid="save"]');
  await expect(page.locator('[data-testid="invoice-number"]')).toBeVisible();
});
```

## Regression Checklist (Manual)

After completing any feature, verify these critical flows still work:

- [ ] Login with valid credentials succeeds
- [ ] Login with invalid credentials shows error (not crash)
- [ ] Dashboard loads with no errors
- [ ] Invoice list loads and paginates
- [ ] At least one financial report loads data
- [ ] Language toggle switches between English and Arabic
- [ ] Sidebar collapses and expands

## Documenting Test Evidence

When claiming DoD criterion 9 (tests pass), document:
```
Quality Gate Evidence:
- npm run build: PASS (output: "built in Xs")
- npm run type-check: PASS (no TypeScript errors)
- Token check: PASS (no hardcoded blue tokens)
- Manual regression: Verified dashboard, invoices, reports all load correctly
```

## Do NOT claim tests passed without running them.
