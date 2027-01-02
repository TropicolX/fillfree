import type { Page } from '@playwright/test';
import { CHATGPT_SITES } from '../src/ai/chatgpt/account';
import { test as base, expect } from './fixtures';
import { startMockOpenAi, type MockOpenAi } from './mock-openai';
import { giveResume, putSetting, storedSetting } from './onboarding-steps';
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

/** The plan's row, while it's a choice. */
const chatGpt = (page: Page) => page.getByRole('group', { name: 'Paying for ChatGPT?' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** What the step says where the ways in were, which is read aloud beside it too. */
const said = (page: Page, words: string) =>
  page.getByRole('main').getByText(words, { exact: true });
/** The step saying the plan is in use. */
const isConnected = async (page: Page) => {
  await expect(title(page)).toHaveText('it works.');
  await expect(page.getByText(/^fillfree now uses your ChatGPT plan\./)).toBeVisible();
};
/** The plan's row in settings, whose own steps are list items too while it's signed in to. */
const planRow = (page: Page) =>
  page
    .getByRole('region', { name: 'Your AI' })
    .getByRole('listitem')
    .filter({ hasText: 'Your ChatGPT plan' });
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

test("connects the plan in place, says once that it's in use, and is ready to go on", async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);

  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();

  await isConnected(page);
  await expect(title(page)).toBeFocused();
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: 'chatgpt', kind: 'chatgpt', model: 'gpt-sol' }),
  ]);
  expect(await storedSetting(page, 'onboardingDone')).toContain('ai');
  // OpenAI's notice comes as they go on, not over what their plan has just written.
  await expect(welcome(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(welcome(page)).toBeVisible();
  await expect(page).toHaveURL(/#\/ai$/);
  await welcome(page).getByRole('button', { name: 'Got it' }).click();
  await expect(page).toHaveURL(/#\/profile$/);
  expect(await storedSetting(page, 'chatGptPlanNoticeShown')).toBe(true);
});

test('in settings, the plan is tested, switched away from and back to, and signed out of at OpenAI', async ({
  page,
  extensionId,
  auth,
}) => {
  await open(page, extensionId);
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await isConnected(page);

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
  await isConnected(page);
  const [plan] = (await storedSetting(page, 'aiConnections')) as { model: string }[];
  await putSetting(page, 'aiConnections', [{ ...plan, model: 'gpt-luna' }]);
  // As after a restore: a backup has no sign-in in it.
  await clearStore(page, 'fillfree-secrets', 'secrets');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);

  const row = planRow(page);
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
  await isConnected(page);
  await clearStore(page, 'fillfree-secrets', 'secrets');
  await usedUp(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);

  const row = planRow(page);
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
  await isConnected(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await welcome(page).getByRole('button', { name: 'Got it' }).click();
  await expect(page).toHaveURL(/#\/profile$/);

  // Signing in again, with the connection gone: no notice this time.
  await putSetting(page, 'aiConnections', []);
  await open(page, extensionId);
  await page.reload();
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await isConnected(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/#\/profile$/);
  await expect(welcome(page)).toHaveCount(0);
});

test('says what it’s waiting for while they’re on OpenAI’s page, till they press “Stop”', async ({
  auth: { server },
  page,
  context,
  extensionId,
}) => {
  server.person.waits = true;
  await open(page, extensionId);

  const opened = context.waitForEvent('page');
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  const signIn = await opened;
  await expect(title(page)).toHaveText('sign in on their page.');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Sign in on OpenAI’s page' }),
  ).toHaveAttribute('aria-current', 'step');

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => signIn.isClosed()).toBe(true);
  await expect(chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' })).toBeVisible();
  await expect(title(page)).toBeFocused();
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

  await expect(said(page, 'Nothing was connected.')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole('link', { name: 'Report it' })).toHaveCount(0);
  await expect(welcome(page)).toHaveCount(0);
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});

test('leads to OpenAI\'s "Manage usage" when the plan\'s usage is used up, and stays signed in', async ({
  page,
  extensionId,
}) => {
  await usedUp(page);
  await open(page, extensionId);

  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();

  await expect(title(page)).toHaveText('you’re in.');
  await expect(said(page, 'You’ve reached your ChatGPT usage limit.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage usage' })).toHaveAttribute(
    'href',
    'https://chatgpt.com/settings/usage',
  );
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: 'chatgpt' }),
  ]);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
});

test('signs out again where nothing came of it and they go on without an AI', async ({
  page,
  extensionId,
}) => {
  const isSignedIn = async () => {
    const name = 'provider:chatgpt:account';
    const kept = (await readStore(page, 'fillfree-secrets', 'secrets', name)) as
      { value: string } | undefined;
    return 'tokens' in (JSON.parse(kept?.value ?? '{}') as object);
  };
  await page.route('https://api.openai.com/v1/models', (route) => route.abort());
  await open(page, extensionId);
  await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  // Kept till they leave it, so that "Try again" goes straight to the plan.
  expect(await isSignedIn()).toBe(true);

  await page.getByRole('button', { name: 'Go on without AI' }).click();

  await expect(page).toHaveURL(/#\/profile$/);
  await expect.poll(isSignedIn).toBe(false);
});

test.describe('with a resume read', () => {
  /** The employer's question on the desk, with what's under it. */
  const sheet = (page: Page) =>
    page.locator('[data-is]').filter({ hasText: 'Tell us a little about yourself.' });

  /** Connects the plan, whose model says `answer` to the first thing it's asked. */
  const connect = async (page: Page, extensionId: string, answer: string) => {
    const asked: string[] = [];
    await page.route('https://api.openai.com/v1/responses', async (route) => {
      asked.push(route.request().postData() ?? '');
      const content = [{ type: 'output_text', text: answer }];
      const response = { status: 'completed', output: [{ type: 'message', content }] };
      const events = [
        { type: 'response.output_text.delta', delta: answer },
        { type: 'response.completed', response: { model: 'gpt-sol', ...response } },
      ];
      await route.fulfill({
        contentType: 'text/event-stream',
        body: events
          .map((each) => `event: ${each.type}\ndata: ${JSON.stringify(each)}\n\n`)
          .join(''),
      });
    });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(sheet(page)).toHaveAttribute('data-is', 'waiting');
    await chatGpt(page).getByRole('button', { name: 'Continue with ChatGPT' }).click();
    await isConnected(page);
    // Asked once: it’s how the connection’s tested, too.
    const first = asked.filter((each) => each.includes('Tell us a little about yourself.'));
    expect(first).toHaveLength(1);
    expect(first[0]).toContain('Parcel');
  };

  test('the first answer is written from it, onto the page', async ({ page, extensionId }) => {
    const answer = 'I’m a senior product designer at Parcel, where I led the checkout redesign.';
    await connect(page, extensionId, answer);
    await expect(sheet(page)).toHaveAttribute('data-is', 'here');
    await expect(sheet(page)).toContainText(answer);
    await expect(sheet(page)).toContainText('Written from your resume');
  });

  test('one the resume doesn’t bear out isn’t shown, and it’s connected all the same', async ({
    page,
    extensionId,
  }) => {
    await connect(
      page,
      extensionId,
      'I’m a senior product designer at Kelpline, where I won 9 awards.',
    );
    await expect(sheet(page)).toHaveAttribute('data-is', 'waiting');
    await expect(page.getByText('Kelpline')).toHaveCount(0);
  });
});
