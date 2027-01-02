import type { Page } from '@playwright/test';
import { KEY_PROVIDERS } from '../src/app/onboarding/key-providers';
import { expect, test } from './fixtures';
import { readStore } from './storage';

/*
 * Connecting an AI with a key, in onboarding (SPEC 4.1). The provider's API is a stand-in routed in
 * the onboarding page itself, and the build grants the providers' sites up front, as the person's
 * "Allow" would.
 */

test.use({ grantedSites: [KEY_PROVIDERS.openai.site, KEY_PROVIDERS.gemini.site] });

const KEY = 'sk-test-key-not-real';

/** OpenAI's models list and Responses API, answering only to `KEY`. */
async function openAiStandIn(page: Page) {
  const asked: { url: string; authorization: string | null; body: unknown }[] = [];
  await page.route('https://api.openai.com/**', async (route) => {
    const request = route.request();
    const authorization = request.headers()['authorization'] ?? null;
    asked.push({ url: request.url(), authorization, body: request.postDataJSON() as unknown });
    if (authorization !== `Bearer ${KEY}`) {
      await route.fulfill({
        status: 401,
        json: { error: { code: 'invalid_api_key', message: 'Incorrect API key provided.' } },
      });
      return;
    }
    if (request.url().endsWith('/v1/models')) {
      await route.fulfill({
        json: {
          data: [{ id: 'gpt-sol' }, { id: 'text-embedding-3-large' }, { id: 'gpt-luna' }],
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        model: 'gpt-sol',
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'ready' }] }],
      },
    });
  });
  return asked;
}

/** What's stored: the connections setting, and the names in the secret store. */
const stored = async (page: Page) => {
  const setting = (await readStore(page, 'fillfree', 'settings', 'aiConnections')) as
    { value: unknown } | undefined;
  return {
    connections: setting?.value ?? [],
    secrets: (await readStore(page, 'fillfree-secrets', 'secrets')) ?? [],
  };
};

const open = async (page: Page, extensionId: string, kind: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/${kind}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

/** The model they want, of those the key has, and the press that tries it. */
const pick = async (page: Page, model: string) => {
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: model }).click();
  await page.getByRole('button', { name: 'Use this model' }).click();
};
/** What the page says where the card was, which is read aloud beside it too. */
const said = (page: Page, words: string) => page.getByRole('main').getByText(words);

test('connects OpenAI with a key: its models, one answer, and only then saved', async ({
  page,
  extensionId,
}) => {
  const asked = await openAiStandIn(page);
  await open(page, extensionId, 'openai');

  // Pressed before a key is pasted, it asks nothing of OpenAI and says to paste one.
  await page.getByRole('button', { name: 'Find my models' }).click();
  await expect(page.getByText('Paste your key first.')).toBeVisible();
  await expect(page.getByLabel('Key', { exact: true })).toBeFocused();
  expect(asked).toEqual([]);

  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await page.getByRole('button', { name: 'Find my models' }).click();
  // Pressed before a model is picked, it tries nothing and says to pick one.
  const model = page.getByRole('button', { name: /Model/ });
  await expect(model).toBeVisible();
  await page.getByRole('button', { name: 'Use this model' }).click();
  await expect(page.getByText('Pick a model first.')).toBeVisible();
  await expect(model).toBeFocused();
  await model.click();
  // Text models only: the embedding model isn't offered.
  await expect(page.getByRole('option')).toHaveText(['gpt-sol', 'gpt-luna']);
  await page.getByRole('option', { name: 'gpt-sol' }).click();
  await expect(page.getByText('Pick a model first.')).toHaveCount(0);
  expect(await stored(page)).toEqual({ connections: [], secrets: [] });
  await page.getByRole('button', { name: 'Use this model' }).click();

  // Back on the step, which says so.
  await expect(page).toHaveURL(/#\/ai$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('it works.');
  await expect(page.getByText(/^fillfree now uses gpt-sol, with your OpenAI key\./)).toBeVisible();
  expect(asked.map(({ url }) => url)).toEqual([
    'https://api.openai.com/v1/models',
    'https://api.openai.com/v1/responses',
  ]);
  expect(asked.every(({ authorization }) => authorization === `Bearer ${KEY}`)).toBe(true);
  expect(asked[1]?.body).toMatchObject({ model: 'gpt-sol', store: false });
  expect(await stored(page)).toMatchObject({
    connections: [{ id: 'openai', kind: 'openai', model: 'gpt-sol' }],
    secrets: ['provider:openai:api-key'],
  });
});

test("saves nothing when the key lists models but the test request doesn't work", async ({
  page,
  extensionId,
}) => {
  await openAiStandIn(page);
  await page.route('https://api.openai.com/v1/responses', (route) =>
    route.fulfill({
      status: 429,
      json: { error: { code: 'insufficient_quota', message: 'You exceeded your current quota.' } },
    }),
  );
  await open(page, extensionId, 'openai');

  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await page.getByRole('button', { name: 'Find my models' }).click();
  await pick(page, 'gpt-sol');

  await expect(said(page, 'OpenAI has no credit left')).toBeVisible();
  expect(await stored(page)).toEqual({ connections: [], secrets: [] });

  // The key is still in its field for the way back to it.
  await page.getByRole('button', { name: 'Pick another way' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
});

test('explains a key OpenAI refuses, and saves nothing', async ({ page, extensionId }) => {
  await openAiStandIn(page);
  await open(page, extensionId, 'openai');

  await page.getByLabel('Key', { exact: true }).fill('sk-wrong-key-not-real');
  await page.getByRole('button', { name: 'Find my models' }).click();

  // On the key field, where it's fixed.
  await expect(page.getByLabel('Key', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('OpenAI didn’t accept this key.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Find my models' })).toBeEnabled();
  expect(await stored(page)).toEqual({ connections: [], secrets: [] });
});

test("tells the person what Google's free tier does before they paste a Gemini key", async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId, 'gemini');
  await expect(page.getByRole('region', { name: 'Before you use a free key' })).toContainText(
    'human reviewers may read it',
  );

  await open(page, extensionId, 'openai');
  await expect(page.getByRole('region', { name: 'Before you use a free key' })).toHaveCount(0);
});

test('tells the person where free models send what they get before an OpenRouter key is pasted, sending nothing', async ({
  page,
  extensionId,
}) => {
  const sent: string[] = [];
  await page.route('https://openrouter.ai/**', async (route) => {
    sent.push(route.request().url());
    await route.abort();
  });
  await open(page, extensionId, 'openrouter');

  await expect(page.getByRole('region', { name: 'Before you use a free model' })).toContainText(
    'OpenRouter sends free requests only to the AI companies your OpenRouter privacy settings allow',
  );
  expect(sent).toEqual([]);
  // A paid provider's own key has no free way in to warn of.
  await open(page, extensionId, 'anthropic');
  await expect(page.getByRole('region', { name: 'Before you use a free model' })).toHaveCount(0);
});
