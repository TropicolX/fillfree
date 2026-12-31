import type { Page } from '@playwright/test';
import { CHATGPT_SITES } from '../src/ai/chatgpt/account';
import { test as base, expect } from './fixtures';
import { startMockOpenAi, type MockOpenAi } from './mock-openai';
import { putSetting, storedSetting } from './onboarding-steps';
import { livesInSettings } from './provider-life';
import { clearStore, readStore } from './storage';

/*
 * Connecting the person's ChatGPT plan in place on onboarding's AI step (SPEC 2.3, provider 1, and
 * 4.1), against stand-ins for auth.openai.com and api.openai.com. The build grants OpenAI's sites
 * up front, as the person's "Allow" would.
 */

const test = base.extend<{ auth: MockOpenAi }>({
  // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
  // eslint-disable-next-line no-empty-pattern
  auth: async ({}, use) => {
    const auth = await startMockOpenAi();
    auth.server.person.email = 'sam@example.com';
    await use(auth);
    await auth.close();
  },
  browserArgs: async ({ auth }, use) => {
    await use(auth.browserArgs);
  },
});
test.use({ grantedSites: CHATGPT_SITES });

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

const chatGpt = (page: Page) => page.getByRole('group', { name: 'Your ChatGPT plan' });
const welcome = (page: Page) =>
  page.getByRole('dialog', { name: 'You’re using your ChatGPT plan' });
/** From here on the plan's models answer that its usage is used up. */
const usedUp = (page: Page) =>
  page.route('https://api.openai.com/v1/responses', (route) =>
    route.fulfill({
      status: 429,
      json: {
        error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'Usage limit' },
      },
    }),
  );

test("connects the plan in place, says once that it's in use, and leaves focus on continue", async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);

  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();

  await expect(welcome(page)).toBeVisible();
  await expect(chatGpt(page)).toContainText('Connected on your ChatGPT plan');
  // Enter while the notice is up never leaves the step behind it.
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/ai$/);
  if (await welcome(page).isVisible()) {
    await welcome(page).getByRole('button', { name: 'Got it' }).click();
  }
  await expect(welcome(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeFocused();
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: 'chatgpt', kind: 'chatgpt', model: 'gpt-sol' }),
  ]);
  expect(await storedSetting(page, 'chatGptPlanNoticeShown')).toBe(true);
  expect(await storedSetting(page, 'onboardingDone')).toContain('ai');
});

test('in settings, the plan is tested, switched away from and back to, and signed out of at OpenAI', async ({
  page,
  extensionId,
  auth,
}) => {
  await open(page, extensionId);
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(chatGpt(page)).toContainText('Connected on your ChatGPT plan');

  await livesInSettings(page, extensionId, {
    name: 'Your ChatGPT plan',
    requests: () => auth.responses.length,
    signOut: true,
    // This computer's registration with OpenAI stays, for signing in again.
    leaves: ['provider:chatgpt:account'],
  });
  // Signed out at OpenAI, not only forgotten here: its refresh token was revoked.
  expect(auth.server.forms.filter(({ endpoint }) => endpoint === 'revoke')).toHaveLength(1);
  // And what's left here is the registration alone: no tokens, and no one's name or email.
  const left = (await readStore(
    page,
    'fillfree-secrets',
    'secrets',
    'provider:chatgpt:account',
  )) as { value: string } | undefined;
  expect(Object.keys(JSON.parse(left?.value ?? '{}') as object).sort()).toEqual([
    'clientId',
    'hostId',
  ]);
});

test('in settings, a signed-out plan is signed in to again from its row, with the model it had', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await welcome(page).getByRole('button', { name: 'Got it' }).click();
  const [plan] = (await storedSetting(page, 'aiConnections')) as { model: string }[];
  await putSetting(page, 'aiConnections', [{ ...plan, model: 'gpt-luna' }]);
  // As after a restore: a backup has no sign-in in it.
  await clearStore(page, 'fillfree-secrets', 'secrets');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);

  const row = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  await expect(row).toContainText('Signed out');
  await row.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(row).toContainText('In use');
  await expect(row).toContainText('The model gpt-luna');
  await expect(row).not.toContainText('Signed out');
  await expect(page).toHaveURL(/\/dashboard\.html#\/settings$/);
  // It works from here, and the part's tile says so.
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText('It answered in');
  await expect(page.getByRole('link', { name: /^Your AI/ })).not.toContainText('Signed out');
  // OpenAI's notice is for the first sign-in alone.
  await expect(welcome(page)).toHaveCount(0);
});

test('in settings, a plan signed in to again with its usage used up works from its row, which says so', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await welcome(page).getByRole('button', { name: 'Got it' }).click();
  await clearStore(page, 'fillfree-secrets', 'secrets');
  await usedUp(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);

  const row = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  await expect(row).toContainText('Signed out');
  await row.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(row).toContainText('You’ve reached your ChatGPT usage limit.');
  await expect(row.getByRole('link', { name: 'Manage usage' })).toBeVisible();
  // They're signed in all the same, so it's the one fillfree uses, and can be signed out of.
  await expect(row).toContainText('In use');
  await expect(row).not.toContainText('Signed out');
  await expect(row.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('shows the notice after the first sign-in only', async ({ page, extensionId }) => {
  await open(page, extensionId);
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await welcome(page).getByRole('button', { name: 'Got it' }).click();
  await expect(chatGpt(page)).toContainText('Connected');

  // Signing in again, with the connection gone: no notice this time.
  await putSetting(page, 'aiConnections', []);
  await page.reload();
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(chatGpt(page)).toContainText('Connected');
  await expect(welcome(page)).toHaveCount(0);
});

test('keeps the tile’s question filled in while they’re on OpenAI’s page, till they press “Stop”', async ({
  auth: { server },
  page,
  context,
  extensionId,
}) => {
  server.person.waits = true;
  await open(page, extensionId);
  /** How much of "ChatGPT?" the highlighter covers, none to all. */
  const filled = () =>
    page.getByText('ChatGPT?', { exact: true }).evaluate((words) => {
      const { transform } = getComputedStyle(words, '::before');
      return transform === 'none' ? 1 : new DOMMatrix(transform).a;
    });
  expect(await filled()).toBe(0);

  const opened = context.waitForEvent('page');
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  const signIn = await opened;
  await expect(chatGpt(page)).toContainText('Finish signing in on OpenAI’s page');
  await page.mouse.move(0, 0);
  await expect.poll(filled).toBe(1);

  await chatGpt(page).getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => signIn.isClosed()).toBe(true);
  await expect(chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' })).toBeFocused();
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});

test("says nothing was connected, quietly, when the person says no on OpenAI's page", async ({
  auth: { server },
  page,
  extensionId,
}) => {
  server.person.declines = true;
  await open(page, extensionId);

  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();

  await expect(chatGpt(page)).toContainText(
    'Nothing was connected. You can try again whenever you like.',
  );
  await expect(chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' })).toBeFocused();
  await expect(welcome(page)).toHaveCount(0);
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});

test('leads to OpenAI\'s "Manage usage" when the plan\'s usage is used up', async ({
  page,
  extensionId,
}) => {
  await usedUp(page);
  await open(page, extensionId);

  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();

  await expect(chatGpt(page)).toContainText('You’ve reached your ChatGPT usage limit.');
  await expect(chatGpt(page).getByRole('link', { name: 'Manage usage' })).toHaveAttribute(
    'href',
    'https://chatgpt.com/settings/usage',
  );
  await expect(welcome(page)).toHaveCount(0);
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});
