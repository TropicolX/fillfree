import type { Page } from '@playwright/test';
import { CHATGPT_SITES } from '../src/ai/chatgpt/account';
import { test as base, expect } from './fixtures';
import { ANSWER, startMockOpenAi, type MockOpenAi } from './mock-openai';
import { readStore } from './storage';

/** The ChatGPT account as the secret store keeps it. */
const account = async (page: Page) => {
  const record = (await readStore(
    page,
    'fillfree-secrets',
    'secrets',
    'provider:chatgpt:account',
  )) as { value: string } | undefined;
  return record === undefined ? undefined : (JSON.parse(record.value) as Record<string, unknown>);
};

/*
 * Signing in with ChatGPT and using the plan in the real browser (SPEC 4.1), against stand-ins for
 * auth.openai.com and api.openai.com. Chromium can't answer its own permission prompt in a test, so
 * this loads a copy of the build whose manifest already grants the three sites, as the person's
 * "Allow" would.
 */

const test = base.extend<{ auth: MockOpenAi; harness: Page }>({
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
  harness: async ({ context, extensionId }, use) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/harness.html`);
    await use(page);
  },
});
test.use({ grantedSites: CHATGPT_SITES });

const status = (page: Page) => page.locator('#status');

test('signs in with ChatGPT in a tab it closes, and signs out at OpenAI', async ({
  auth: { server },
  context,
  harness,
}) => {
  const opened = context.waitForEvent('page');
  await harness.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  const signInTab = await opened;

  await expect(status(harness)).toHaveText('signed in as sam@example.com');
  await expect.poll(() => signInTab.isClosed()).toBe(true);
  expect(await account(harness)).toMatchObject({
    identity: { email: 'sam@example.com' },
    tokens: { scopes: expect.arrayContaining(['chatgpt.tokens.use.direct']) as unknown },
  });
  expect(server.forms.map(({ form }) => form['grant_type'])).toEqual(['authorization_code']);
  expect(server.keyFetches).toBe(1);

  await harness.getByRole('button', { name: 'sign out' }).click();

  await expect(status(harness)).toHaveText('signed out');
  expect(server.forms.at(-1)?.endpoint).toBe('revoke');
  // The session and who it was are gone; the host and the registration stay for next time.
  expect(Object.keys((await account(harness)) ?? {}).sort()).toEqual(['clientId', 'hostId']);
});

test('comes back to the page that started the sign-in, wherever its tab is', async ({
  context,
  harness,
}) => {
  // Another tab after fillfree's, so the sign-in tab doesn't open beside the page that started it.
  await context.newPage();
  await harness.bringToFront();
  const opened = context.waitForEvent('page');
  await harness.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  const signInTab = await opened;

  await expect(status(harness)).toHaveText('signed in as sam@example.com');
  await expect.poll(() => signInTab.isClosed()).toBe(true);
  const active = await harness.evaluate(
    async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.url,
  );
  expect(active).toContain('/harness.html');
});

test("says so when the person says no on OpenAI's page", async ({ auth: { server }, harness }) => {
  server.person.declines = true;

  await harness.getByRole('button', { name: 'Continue with ChatGPT' }).click();

  await expect(status(harness)).toHaveText('not signed in: denied');
  expect(server.forms).toEqual([]);
});

test('gets a streamed answer on the plan, refreshes a refused token, and stops at sign-out', async ({
  auth: { server, responses },
  harness,
}) => {
  const ask = harness.getByRole('button', { name: 'ask ChatGPT' });
  await harness.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(status(harness)).toHaveText('signed in as sam@example.com');

  await ask.click();
  await expect(status(harness)).toHaveText(`GPT Sol answered: ${ANSWER}`);
  expect(responses.at(-1)).toMatchObject({ model: 'gpt-sol', store: false, stream: true });

  // An hour on: OpenAI refuses the access token, so fillfree refreshes it and asks again.
  server.expireAccessTokens();
  await status(harness).evaluate((output) => {
    output.textContent = '';
  });
  await ask.click();
  await expect(status(harness)).toHaveText(`GPT Sol answered: ${ANSWER}`);
  expect(server.forms.map(({ form }) => form['grant_type'])).toEqual([
    'authorization_code',
    'refresh_token',
  ]);

  await harness.getByRole('button', { name: 'sign out' }).click();
  await expect(status(harness)).toHaveText('signed out');
  await ask.click();
  await expect(status(harness)).toHaveText('not answered: signed-out');
});
