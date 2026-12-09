import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { expect, test } from './fixtures';
import { storedSetting } from './onboarding-steps';

/*
 * Connect with OpenRouter, live (SPEC 2.3's "free AI in one click"), opt-in: LIVE_CHECKS=1 runs it.
 * With no OpenRouter account it goes as far as OpenRouter's own page and no further: the card opens
 * OpenRouter's sign-in in a tab, OpenRouter asks for an account first and keeps fillfree's sign-in
 * to come back to, and "stop" closes the tab with nothing kept. Branded Chrome ignores
 * --load-extension, so Playwright's Chromium stands in for it, as in the release checks. The Firefox
 * run is openrouter-live.firefox.spec.ts.
 */

test.skip(process.env['LIVE_CHECKS'] !== '1', 'a live check: LIVE_CHECKS=1 runs it');
// Traces record what pages send and show; a live check keeps none.
test.use({ grantedSites: OPENROUTER_SITES, trace: 'off' });

for (const { channel, browser } of [
  { channel: 'chromium', browser: "Playwright's Chromium, for Chrome" },
  { channel: 'msedge', browser: 'Microsoft Edge' },
]) {
  test.describe(browser, () => {
    test.use({ browserChannel: channel });

    test("Connect OpenRouter reaches OpenRouter's own page, and stop closes it", async ({
      page,
      context,
      extensionId,
    }) => {
      await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      const opened = context.waitForEvent('page');

      await page
        .getByRole('group', { name: 'Free AI with OpenRouter' })
        .getByRole('button', { name: 'Connect OpenRouter' })
        .click();

      // OpenRouter asks for an account first, and keeps fillfree's whole sign-in to come back to.
      const tab = await opened;
      await tab.waitForURL(/^https:\/\/openrouter\.ai\/sign-(up|in)\b/, { timeout: 30_000 });
      await expect(tab).toHaveTitle(/OpenRouter/);
      const address = new URL(new URL(tab.url()).searchParams.get('redirect_url') ?? '');
      expect(`${address.origin}${address.pathname}`).toBe('https://openrouter.ai/auth');
      expect(address.searchParams.get('callback_url')).toMatch(
        /^http:\/\/localhost:\d+\/callback$/,
      );
      expect(address.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
      expect(address.searchParams.get('code_challenge_method')).toBe('S256');
      expect(address.searchParams.get('state')).toMatch(/^[\w-]{16,}$/);
      expect(address.searchParams.get('key_label')).toBe('fillfree');

      await page.getByRole('button', { name: 'Stop' }).click();

      await expect.poll(() => tab.isClosed()).toBe(true);
      await expect(page.getByRole('button', { name: 'Connect OpenRouter' })).toBeVisible();
      expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
    });
  });
}
