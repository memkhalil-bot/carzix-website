/**
 * ERP Navigation E2E Tests
 *
 * ENVIRONMENT REQUIREMENT: These tests require:
 * 1. A running dev server (npm run dev)
 * 2. A configured Supabase project with valid VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
 * 3. A test user account with ERP access
 *
 * Set env vars before running:
 *   TEST_ERP_EMAIL=test@example.com
 *   TEST_ERP_PASSWORD=testpassword
 *
 * Tests that require a live Supabase environment are marked with
 * [requires-supabase] in their title and will be skipped if
 * SKIP_SUPABASE_TESTS=true is set.
 */

import { test, expect } from '@playwright/test';

const SKIP_SUPABASE = process.env.SKIP_SUPABASE_TESTS === 'true';

test.describe('ERP public routes', () => {
  test('marketing site loads at root', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/CARZIX/i);
  });

  test('ERP login page is accessible', async ({ page }) => {
    await page.goto('/erp');
    // Should show login form or redirect to login
    await expect(page.locator('body')).toBeVisible();
  });
});

test.describe('[requires-supabase] ERP authenticated navigation', () => {
  test.skip(SKIP_SUPABASE, 'Skipped: SKIP_SUPABASE_TESTS=true');

  test.beforeEach(async ({ page }) => {
    const email = process.env.TEST_ERP_EMAIL;
    const password = process.env.TEST_ERP_PASSWORD;
    if (!email || !password) {
      test.skip();
      return;
    }
    await page.goto('/erp/login');
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/erp/dashboard', { timeout: 10000 });
  });

  test('dashboard renders stat cards', async ({ page }) => {
    await expect(page.locator('[data-testid="stat-card"]').first()).toBeVisible({ timeout: 5000 });
  });

  test('sidebar navigation to customers page', async ({ page }) => {
    await page.click('a[href="/erp/customers"]');
    await page.waitForURL('/erp/customers');
    await expect(page.locator('table')).toBeVisible({ timeout: 5000 });
  });

  test('customers page has search bar', async ({ page }) => {
    await page.goto('/erp/customers');
    await expect(page.locator('input[type="search"], input[placeholder*="Search"], input[placeholder*="بحث"]')).toBeVisible();
  });

  test('RTL mode: switching to Arabic flips page direction', async ({ page }) => {
    // Find language toggle in topbar
    const langToggle = page.locator('[data-testid="lang-toggle"], button:has-text("AR"), button:has-text("عر")');
    await langToggle.click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });
});
