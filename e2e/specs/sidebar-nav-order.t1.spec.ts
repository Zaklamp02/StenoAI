import { test, expect } from '../fixtures/electron';

/**
 * T1 -- the sidebar's top-level order. Calendar sits directly under Home,
 * since it is the page people open most after it, and clicking it opens the
 * Calendar route.
 */

test('Calendar is the second sidebar item, right after Home', async ({ launchApp }) => {
  // An installed model skips the setup wizard, so the sidebar renders.
  const { page } = await launchApp({
    mockIpc: true,
    env: { STENOAI_E2E_MOCK_PARAKEET_INSTALLED: '1' },
  });

  const labels = page.locator('nav .sb-row > span.flex-1');
  await expect(labels.nth(0)).toHaveText('Home');
  await expect(labels.nth(1)).toHaveText('Calendar');
  await expect(labels.nth(2)).toHaveText('All notes');

  await page.locator('nav .sb-row', { hasText: 'Calendar' }).click();
  await expect(page.locator('nav .sb-row[aria-current="page"]')).toHaveText(/Calendar/);
});
