import type { Page } from '@playwright/test';
import { addToClaude, ClaudeApp } from './claude-app';
import { test as base, expect } from './fixtures';
import { storedSetting } from './onboarding-steps';

/*
 * The person's Claude plan, through Claude's own desktop app (SPEC 2.3): the file fillfree makes,
 * the helper program in it, and a session's answers, with only Claude itself stood in for. The
 * build grants this computer's address up front, as the person's "Allow" would.
 */

const test = base.extend<{ claude: ClaudeApp }>({
  // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
  // eslint-disable-next-line no-empty-pattern
  claude: async ({}, use) => {
    const claude = new ClaudeApp();
    await use(claude);
    await claude.close();
  },
});
test.use({ grantedSites: ['http://127.0.0.1/*'] });
// The helper has three places it can be at on a computer, so there's one of it at a time.
test.describe.configure({ mode: 'serial' });

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const step = (page: Page) => page.getByRole('main').locator('[aria-current="step"]');

test('is added to Claude, started there, and has answered before it’s said to work', async ({
  page,
  extensionId,
  claude,
}) => {
  await open(page, extensionId);
  await page.getByRole('button', { name: 'Continue with Claude' }).click();
  await expect(title(page)).toHaveText('add it to Claude.');
  await expect(step(page)).toContainText('Add fillfree to Claude');

  await addToClaude(page, claude);
  await expect(title(page)).toHaveText('start it in Claude.');
  const opens = page.getByRole('link', { name: 'Open Claude', exact: true });
  await expect(opens).toHaveAttribute(
    'href',
    `claude://code/new?folder=${encodeURIComponent(claude.folder)}&q=%2Fstart`,
  );
  // Added and not answered yet, so nothing says it's connected.
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();

  claude.start();
  await expect(title(page)).toHaveText('it works.');
  await expect(page.getByText(/^fillfree now uses your Claude plan\./)).toBeVisible();
  await expect.poll(() => claude.asked.length).toBeGreaterThan(0);
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: 'desktop', kind: 'desktop' }),
  ]);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/#\/profile$/);
});
