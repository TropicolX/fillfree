import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';
import { readStore } from './storage';

/*
 * Connecting a server that speaks OpenAI's API, in onboarding (SPEC 2.3, providers 4 and 5): Ollama
 * on this computer, and a service elsewhere with its own key. The servers are stand-ins routed in
 * the onboarding page, and the build grants their sites up front, as the person's "Allow" would.
 */

test.use({ grantedSites: ['http://localhost/*', 'https://llm.example.com/*'] });

/** An OpenAI-compatible server: its models, and one answer, to whoever `allowed` lets in. */
function standIn(allowed: (route: Route) => boolean = () => true) {
  const asked: { url: string; authorization: string | undefined; body: unknown }[] = [];
  const answer = async (route: Route) => {
    const request = route.request();
    asked.push({
      url: request.url(),
      authorization: request.headers()['authorization'],
      body: request.postDataJSON() as unknown,
    });
    if (!allowed(route)) {
      await route.fulfill({ status: 403, body: '' });
      return;
    }
    if (request.url().endsWith('/models')) {
      await route.fulfill({ json: { data: [{ id: 'llama-local' }] } });
      return;
    }
    await route.fulfill({
      json: {
        model: 'llama-local',
        choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
      },
    });
  };
  return { asked, answer };
}

const open = async (page: Page, extensionId: string, kind: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/${kind}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

const connectTo = async (page: Page) => {
  await page.getByRole('button', { name: 'Find its models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'llama-local' }).click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
};

const connections = async (page: Page) =>
  (
    (await readStore(page, 'fillfree', 'settings', 'aiConnections')) as
      { value: unknown } | undefined
  )?.value;

test('connects Ollama on this computer at its usual address, with no key', async ({
  page,
  extensionId,
}) => {
  const { asked, answer } = standIn();
  await page.route('http://localhost:11434/**', answer);
  await open(page, extensionId, 'ollama');
  await expect(page.getByLabel('Address')).toHaveValue('http://localhost:11434/v1');

  await connectTo(page);

  await expect(page.getByRole('heading', { name: 'Ollama is connected.' })).toBeVisible();
  expect(asked.map(({ url }) => url)).toEqual([
    'http://localhost:11434/v1/models',
    'http://localhost:11434/v1/chat/completions',
  ]);
  expect(await connections(page)).toEqual([
    expect.objectContaining({
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: 'http://localhost:11434/v1',
    }),
  ]);
  // Saving with no key clears any old one, so the secret store may exist, but it holds nothing.
  expect((await readStore(page, 'fillfree-secrets', 'secrets')) ?? []).toEqual([]);
});

test('says how to let Ollama answer fillfree, before and when Ollama turns it away', async ({
  page,
  extensionId,
}) => {
  const { answer } = standIn(() => false);
  await page.route('http://localhost:11434/**', answer);
  await open(page, extensionId, 'ollama');
  const allow = `Set OLLAMA_ORIGINS to chrome-extension://${extensionId}, then restart Ollama.`;
  await expect(page.getByRole('region', { name: 'Let Ollama answer fillfree' })).toContainText(
    allow,
  );

  await page.getByRole('button', { name: 'Find its models' }).click();

  await expect(page.getByRole('alert')).toContainText('Ollama turned fillfree away');
  await expect(page.getByRole('alert')).toContainText('Set OLLAMA_ORIGINS as the note above says');
});

test("says when nothing answers at the address: Ollama isn't running", async ({
  page,
  extensionId,
}) => {
  await page.route('http://localhost:11434/**', (route) => route.abort('connectionrefused'));
  await open(page, extensionId, 'ollama');

  await page.getByRole('button', { name: 'Find its models' }).click();

  await expect(page.getByRole('alert')).toContainText(
    'fillfree couldn’t reach Ollama at localhost:11434',
  );
  await expect(page.getByRole('alert')).toContainText('Check that Ollama is running');
});

test('connects a service elsewhere with its own key, sent only there', async ({
  page,
  extensionId,
}) => {
  const KEY = 'endpoint-key-not-real';
  const { asked, answer } = standIn(
    (route) => route.request().headers()['authorization'] === `Bearer ${KEY}`,
  );
  await page.route('https://llm.example.com/**', answer);
  await open(page, extensionId, 'compatible');

  await page.getByLabel('Address').fill('https://llm.example.com/v1');
  await page.getByLabel('Key, if it needs one').fill(KEY);
  await connectTo(page);

  await expect(page.getByRole('heading', { name: 'Your endpoint is connected.' })).toBeVisible();
  expect(asked.every(({ authorization }) => authorization === `Bearer ${KEY}`)).toBe(true);
  expect(await readStore(page, 'fillfree-secrets', 'secrets')).toEqual([
    'provider:compatible:api-key',
  ]);
});

test('asks for the key a local server wants, on the key field, then connects with it', async ({
  page,
  extensionId,
}) => {
  const KEY = 'lm-studio-token-not-real';
  const { answer } = standIn(
    (route) => route.request().headers()['authorization'] === `Bearer ${KEY}`,
  );
  await page.route('http://localhost:1234/**', async (route) => {
    if (route.request().headers()['authorization'] === `Bearer ${KEY}`) return answer(route);
    await route.fulfill({ status: 401, json: { error: { message: 'Unauthorized' } } });
  });
  await open(page, extensionId, 'lm-studio');

  await page.getByRole('button', { name: 'Find its models' }).click();
  const key = page.getByLabel('Key, if it needs one');
  await expect(key).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText('LM Studio asks for a key. Paste the one it gave you.'),
  ).toBeVisible();

  await key.fill(KEY);
  await connectTo(page);
  await expect(page.getByRole('heading', { name: 'LM Studio is connected.' })).toBeVisible();
});

test("says when an address isn't one fillfree can use", async ({ page, extensionId }) => {
  await open(page, extensionId, 'local');

  // With none, it says to type one first, on the field.
  await page.getByLabel('Address').fill('');
  await page.getByRole('button', { name: 'Find its models' }).click();
  await expect(page.getByText('Type its address first.')).toBeVisible();
  await expect(page.getByLabel('Address')).toBeFocused();

  await page.getByLabel('Address').fill('localhost:8080');
  await page.getByRole('button', { name: 'Find its models' }).click();

  await expect(page.getByLabel('Address')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('it starts with http:// or https://.')).toBeVisible();
});
