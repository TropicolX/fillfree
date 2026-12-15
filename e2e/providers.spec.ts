import type { Page, Route } from '@playwright/test';
import { KEY_PROVIDERS } from '../src/app/onboarding/key-providers';
import { expect, test } from './fixtures';
import { storedSetting } from './onboarding-steps';
import { livesInSettings, secretsKept } from './provider-life';

/*
 * Each provider a person connects with a key or an address (SPEC 2.3, providers 2, 4 and 5),
 * through its whole life (SPEC 4.1: "connected, tested with a 'test connection' button, switched
 * and removed"): connected on its own page, then, in settings, tested, switched away from and back
 * to, and removed with its key. Each provider's API is a stand-in routed in the page, answering in
 * that provider's own shapes, and the build grants their sites up front, as the person's "Allow"
 * would. The ChatGPT plan, Chrome's built-in AI and "Connect with OpenRouter" have ways in of
 * their own, so their lives are in their own specs.
 */

test.use({
  grantedSites: [
    ...Object.values(KEY_PROVIDERS).map(({ site }) => site),
    'http://localhost/*',
    'https://llm.example.com/*',
  ],
});

/** Made up, and in no real key's shape past the start each provider's keys have. */
const KEY = 'key-for-a-stand-in-not-real';

/** A request a stand-in got: where it went, and the key it came with, wherever that provider puts it. */
interface Asked {
  url: string;
  key: string | undefined;
}

/**
 * Routes `site` to a stand-in that lists `models` at an address ending `list` and answers
 * anything else with `answer`, to whoever sends `key` in `header`. With no `key` it answers
 * anyone, and with `openList` its list does, as OpenRouter's does.
 */
async function standIn(
  page: Page,
  site: string,
  {
    header,
    key,
    openList = false,
    list,
    models,
    answer,
  }: {
    header?: string;
    key?: string;
    openList?: boolean;
    list: RegExp;
    models: unknown;
    answer: unknown;
  },
): Promise<Asked[]> {
  const asked: Asked[] = [];
  await page.route(site, async (route: Route) => {
    const request = route.request();
    const sent = header === undefined ? undefined : request.headers()[header];
    const listing = list.test(new URL(request.url()).pathname);
    asked.push({ url: request.url(), key: sent });
    if (key !== undefined && sent !== key && !(listing && openList)) {
      await route.fulfill({ status: 401, json: { error: { message: 'No such key.' } } });
      return;
    }
    await route.fulfill({ json: listing ? models : answer });
  });
  return asked;
}

/** An answer in the shape OpenAI's chat endpoint gives, as the servers that speak it do. */
const chatAnswer = (model: string) => ({
  model,
  choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
});

interface Way {
  /** Its page in onboarding, `#/connect/<kind>`, and the kind its connection is saved as. */
  kind: string;
  /** Its row's name in settings. */
  name: string;
  /** Routes its stand-in, and gives back what the stand-in is asked. */
  serve: (page: Page) => Promise<Asked[]>;
  /** Fills in its page, up to finding its models. */
  fill: (page: Page) => Promise<void>;
  find: 'Find my models' | 'Find its models';
  /** The model to pick, as its list names it. */
  model: string;
  /** Where its test request goes. */
  asks: RegExp;
  /** What its key is kept as, for the ones that have one. */
  secret?: string;
}

const pasteKey = (page: Page) => page.getByLabel('Key', { exact: true }).fill(KEY);
const server = (address: string | undefined, key: boolean) => async (page: Page) => {
  if (address !== undefined) await page.getByLabel('Address').fill(address);
  if (key) await page.getByLabel('Key, if it needs one').fill(KEY);
};
const compatible = (page: Page, site: string, key?: string) =>
  standIn(page, site, {
    ...(key === undefined ? {} : { header: 'authorization', key: `Bearer ${key}` }),
    list: /\/models$/,
    models: { data: [{ id: 'llama-local' }] },
    answer: chatAnswer('llama-local'),
  });

const WAYS: readonly Way[] = [
  {
    kind: 'gemini',
    name: 'Your Gemini key',
    serve: (page) =>
      standIn(page, 'https://generativelanguage.googleapis.com/**', {
        header: 'x-goog-api-key',
        key: KEY,
        list: /\/models$/,
        models: {
          models: [
            {
              name: 'models/gemini-stand-in',
              displayName: 'Gemini Stand-in',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        },
        answer: {
          candidates: [
            { content: { role: 'model', parts: [{ text: 'ready' }] }, finishReason: 'STOP' },
          ],
          usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 1 },
        },
      }),
    fill: pasteKey,
    find: 'Find my models',
    model: 'Gemini Stand-in',
    asks: /\/v1beta\/models\/gemini-stand-in:generateContent$/,
    secret: 'provider:gemini:api-key',
  },
  {
    kind: 'openai',
    name: 'Your OpenAI key',
    serve: (page) =>
      standIn(page, 'https://api.openai.com/**', {
        header: 'authorization',
        key: `Bearer ${KEY}`,
        list: /\/models$/,
        models: { data: [{ id: 'gpt-sol' }] },
        answer: {
          model: 'gpt-sol',
          status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'ready' }] }],
        },
      }),
    fill: pasteKey,
    find: 'Find my models',
    model: 'gpt-sol',
    asks: /\/v1\/responses$/,
    secret: 'provider:openai:api-key',
  },
  {
    kind: 'anthropic',
    name: 'Your Anthropic key',
    serve: (page) =>
      // Anthropic's SDK sends the key as a bearer token.
      standIn(page, 'https://api.anthropic.com/**', {
        header: 'authorization',
        key: `Bearer ${KEY}`,
        list: /\/models$/,
        models: {
          data: [
            {
              type: 'model',
              id: 'claude-stand-in',
              display_name: 'Claude Stand-in',
              created_at: '2026-01-01T00:00:00Z',
              lifecycle: 'active',
              max_input_tokens: 200000,
            },
          ],
          has_more: false,
          first_id: 'claude-stand-in',
          last_id: 'claude-stand-in',
        },
        answer: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-stand-in',
          content: [{ type: 'text', text: 'ready' }],
          stop_reason: 'end_turn',
          stop_sequence: null,
          usage: { input_tokens: 8, output_tokens: 1 },
        },
      }),
    fill: pasteKey,
    find: 'Find my models',
    model: 'Claude Stand-in',
    asks: /\/v1\/messages$/,
    secret: 'provider:anthropic:api-key',
  },
  {
    kind: 'openrouter',
    name: 'Your OpenRouter key',
    serve: (page) =>
      standIn(page, 'https://openrouter.ai/**', {
        header: 'authorization',
        key: `Bearer ${KEY}`,
        openList: true,
        list: /\/models$/,
        models: { data: [{ id: 'heron/lark-70b', name: 'Lark 70B', context_length: 131072 }] },
        answer: chatAnswer('heron/lark-70b'),
      }),
    fill: pasteKey,
    find: 'Find my models',
    model: 'Lark 70B',
    asks: /\/api\/v1\/chat\/completions$/,
    secret: 'provider:openrouter:api-key',
  },
  {
    kind: 'ollama',
    name: 'Ollama',
    serve: (page) => compatible(page, 'http://localhost:11434/**'),
    fill: server(undefined, false),
    find: 'Find its models',
    model: 'llama-local',
    asks: /^http:\/\/localhost:11434\/v1\/chat\/completions$/,
  },
  {
    kind: 'lm-studio',
    name: 'LM Studio',
    serve: (page) => compatible(page, 'http://localhost:1234/**'),
    fill: server(undefined, false),
    find: 'Find its models',
    model: 'llama-local',
    asks: /^http:\/\/localhost:1234\/v1\/chat\/completions$/,
  },
  {
    kind: 'local',
    name: 'Your local model server',
    serve: (page) => compatible(page, 'http://localhost:8080/**'),
    fill: server('http://localhost:8080/v1', false),
    find: 'Find its models',
    model: 'llama-local',
    asks: /^http:\/\/localhost:8080\/v1\/chat\/completions$/,
  },
  {
    kind: 'compatible',
    name: 'Your endpoint',
    serve: (page) => compatible(page, 'https://llm.example.com/**', KEY),
    fill: server('https://llm.example.com/v1', true),
    find: 'Find its models',
    model: 'llama-local',
    asks: /^https:\/\/llm\.example\.com\/v1\/chat\/completions$/,
    secret: 'provider:compatible:api-key',
  },
];

for (const way of WAYS) {
  test(`${way.name}: connected, tested, switched to and removed`, async ({ page, extensionId }) => {
    const asked = await way.serve(page);

    // Connected, on its own page: its models, one small request, and only then saved.
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/${way.kind}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await way.fill(page);
    await page.getByRole('button', { name: way.find }).click();
    await page.getByRole('button', { name: /Model/ }).click();
    await page.getByRole('option', { name: way.model }).click();
    await page.getByRole('button', { name: 'Test and connect' }).click();
    await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible();
    expect(await storedSetting(page, 'aiConnections')).toEqual([
      expect.objectContaining({ kind: way.kind }),
    ]);
    expect(await secretsKept(page)).toEqual(way.secret === undefined ? [] : [way.secret]);

    // Then its life in settings: tested, switched away from and back to, and removed.
    await livesInSettings(page, extensionId, { name: way.name, requests: () => asked.length });
    // What "Test it" sent went where this provider answers, with its key if it has one.
    expect(asked.at(-1)?.url).toMatch(way.asks);
    if (way.secret !== undefined) expect(asked.at(-1)?.key).toContain(KEY);
  });
}

test('a server’s empty address box says the shape of an address under it, not in its grey', async ({
  page,
  extensionId,
}) => {
  const examples = [
    ['local', 'http://localhost:8080/v1'],
    ['compatible', 'https://llm.example.com/v1'],
  ] as const;
  for (const [kind, example] of examples) {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/${kind}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const address = page.getByLabel('Address');
    await expect(address).toHaveValue('');
    await expect(address).not.toHaveAttribute('placeholder');
    await expect(address).toHaveAccessibleDescription(`Up to and including /v1, like ${example}.`);
  }
});

test('a connection’s model is changed in settings: its list asked for with its key, the new one tried, then kept', async ({
  page,
  extensionId,
}) => {
  const tried: string[] = [];
  const keys: (string | undefined)[] = [];
  await page.route('https://openrouter.ai/**', async (route: Route) => {
    const request = route.request();
    keys.push(request.headers()['authorization']);
    if (new URL(request.url()).pathname.endsWith('/models')) {
      await route.fulfill({
        json: {
          data: [
            { id: 'heron/lark-70b', name: 'Lark 70B', context_length: 131072 },
            { id: 'heron/wren-8b', name: 'Wren 8B', context_length: 64000 },
          ],
        },
      });
      return;
    }
    const { model } = request.postDataJSON() as { model: string };
    tried.push(model);
    await route.fulfill({ json: chatAnswer(model) });
  });

  // Connected with one model, as a person does.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/openrouter`);
  await pasteKey(page);
  await page.getByRole('button', { name: 'Find my models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'Lark 70B' }).click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible();

  // In settings, "Change model" lists what the key can use, with the one in use chosen.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const row = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  await expect(row).toContainText('The model heron/lark-70b');
  await row.getByRole('button', { name: 'Change model' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change the model' });
  const model = dialog.getByRole('button', { name: /Model/ });
  await expect(model).toContainText('Lark 70B');
  await model.click();
  await page.getByRole('option', { name: 'Wren 8B' }).click();
  await dialog.getByRole('button', { name: 'Test and use it' }).click();

  // Tried with the key the connection has, then kept: its key is where it was.
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('The model heron/wren-8b');
  expect(tried).toEqual(['heron/lark-70b', 'heron/wren-8b']);
  expect(keys.at(-1)).toBe(`Bearer ${KEY}`);
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({
      kind: 'openrouter',
      model: 'heron/wren-8b',
      capabilities: expect.objectContaining({ contextTokens: 64000 }),
    }),
  ]);
  expect(await secretsKept(page)).toEqual(['provider:openrouter:api-key']);
});

test('a connection’s key is changed in settings: the new one tried in its place, then kept', async ({
  page,
  extensionId,
}) => {
  const NEW = 'another-key-for-a-stand-in-not-real';
  // The key OpenRouter's stand-in takes: the first, until it's revoked there for the second.
  let taken = KEY;
  const sent: (string | undefined)[] = [];
  await page.route('https://openrouter.ai/**', async (route: Route) => {
    const request = route.request();
    if (new URL(request.url()).pathname.endsWith('/models')) {
      await route.fulfill({ json: { data: [{ id: 'heron/lark-70b', name: 'Lark 70B' }] } });
      return;
    }
    const key = request.headers()['authorization'];
    sent.push(key);
    if (key !== `Bearer ${taken}`) {
      await route.fulfill({ status: 401, json: { error: { message: 'User not found.' } } });
      return;
    }
    await route.fulfill({ json: chatAnswer('heron/lark-70b') });
  });

  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/openrouter`);
  await pasteKey(page);
  await page.getByRole('button', { name: 'Find my models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'Lark 70B' }).click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible();

  // The key stops working, as when it's revoked: the row's test says so, and where to paste one.
  taken = NEW;
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const row = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(
    "OpenRouter didn't accept the key. Check that the whole key was copied, then paste it again with “Change key”.",
  );

  // A key that doesn't work either is said on the field, and the one kept is left alone.
  await row.getByRole('button', { name: 'Change key' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change the key' });
  const field = dialog.getByLabel('Key', { exact: true });
  await expect(field).toBeFocused();
  await field.fill('a-key-nobody-takes-not-real');
  await dialog.getByRole('button', { name: 'Test and keep it' }).click();
  await expect(dialog).toContainText(
    "OpenRouter didn't accept the key. Check that the whole key was copied, then paste it again.",
  );

  // The right one is tried in its place, then kept: the next test goes out with it.
  await field.fill(NEW);
  await dialog.getByRole('button', { name: 'Test and keep it' }).click();
  await expect(dialog).toBeHidden();
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(/It answered in (under a second|\d+\.\d seconds)\./);
  expect(sent.slice(-2)).toEqual([`Bearer ${NEW}`, `Bearer ${NEW}`]);
  // The connection itself is as it was, with one key kept for it.
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ kind: 'openrouter', model: 'heron/lark-70b' }),
  ]);
  expect(await secretsKept(page)).toEqual(['provider:openrouter:api-key']);
});
