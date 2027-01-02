import type { Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import {
  signInOn,
  STAND_IN_KEY,
  startMockOpenRouter,
  type MockOpenRouter,
} from './mock-openrouter';
import { settled, storedSetting } from './onboarding-steps';
import { livesInSettings } from './provider-life';
import { readStore } from './storage';
import { connectAis } from './your-ais';

/*
 * Onboarding's AI step (SPEC 4.1, step 2), with OpenRouter connecting in place against a stand-in
 * for openrouter.ai: SPEC 2.3's "free AI in one click". Chromium can't answer its own permission
 * prompt in a test, so this loads a build whose manifest already grants OpenRouter's sites, as the
 * person's "Allow" would. Chrome’s built-in AI is a stand-in, in the state each test needs, so its
 * card is the same in every run.
 */

const test = base.extend<{ openRouter: MockOpenRouter }>({
  // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
  // eslint-disable-next-line no-empty-pattern
  openRouter: async ({}, use) => {
    const openRouter = await startMockOpenRouter();
    await use(openRouter);
    await openRouter.close();
  },
  browserArgs: async ({ openRouter }, use) => {
    await use(openRouter.browserArgs);
  },
});
test.use({ grantedSites: OPENROUTER_SITES });

/** What Chrome’s built-in AI is like here: none at all, or what its `availability()` says. */
type ChromeAi = 'none' | 'unavailable' | 'downloadable';

async function openAiStep(page: Page, extensionId: string, chromeAi: ChromeAi = 'unavailable') {
  await page.addInitScript((state: ChromeAi) => {
    if (state === 'none') {
      Reflect.deleteProperty(globalThis, 'LanguageModel');
      return;
    }
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve(state),
        create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
      },
    });
  }, chromeAi);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

/** A way in, by its card's title: what it's for while it's a choice, and its name once connected. */
const card = (page: Page, title: string) => page.getByRole('group', { name: title });
const PLAN = 'Paying for ChatGPT?';
const CLAUDE = 'Paying for Claude?';
const FREE = 'Not paying?';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** What the step says where the ways in were, which is read aloud beside it too. */
const said = (page: Page, words: string) =>
  page.getByRole('main').getByText(words, { exact: true });
const ways = (page: Page) => page.getByRole('heading', { level: 2 });
const otherWays = (page: Page) => page.getByRole('button', { name: 'Other ways' });
const goesOn = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });

const CAPABLE = { strong: true, structured: true, streaming: true, contextTokens: 131072 };
/** The free AI, as it's kept once OpenRouter is connected. */
const FREE_AI = {
  id: 'openrouter-free',
  kind: 'openrouter',
  model: 'heron/lark-70b:free',
  capabilities: CAPABLE,
} as const;

test('offers the three ways it recommends, the rest a press away, and goes on without an AI', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);

  // A plan they pay for, or else free models (SPEC 2.3), each led by who it's for.
  await expect(title(page)).toHaveText('pick your AI.');
  await expect(ways(page)).toHaveText([PLAN, CLAUDE, FREE]);
  await otherWays(page).click();
  // Providers 2 to 5.
  await expect(title(page)).toHaveText('other ways.');
  await expect(title(page)).toBeFocused();
  await expect(ways(page)).toHaveText([
    'A free Gemini key',
    'Chrome’s built-in AI',
    'A model on this computer',
    'Your own key',
  ]);
  await page.getByRole('button', { name: 'Back to the first ones' }).click();
  await expect(title(page)).toHaveText('pick your AI.');
  await expect(title(page)).toBeFocused();
  await expect(ways(page)).toHaveText([PLAN, CLAUDE, FREE]);

  // Nothing to continue with yet: the way on is "Go on without AI".
  await expect(goesOn(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Go on without AI' }).click();
  await expect(page).toHaveURL(/#\/profile$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('ai');
});

test('says what an AI is for and what it’s given, and that the rest works without one', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  for (const words of [
    'It writes your answers and letters from your own resume. Everything else works without one.',
    'Your AI reads your resume once, then only what each question needs.',
  ]) {
    await expect(page.getByText(words, { exact: true })).toBeVisible();
  }
});

test('each way in says what it is and what it costs, in plain lines, before its button', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId, 'downloadable');
  // Where what's sent goes is on the card before anything is sent (SPEC 2.3).
  await expect(card(page, PLAN)).toContainText(
    'Your Plus or Pro plan. It counts toward your limits.',
  );
  await expect(card(page, FREE)).toContainText(
    'Free models, no card. They may keep what you send.',
  );
  await otherWays(page).click();
  for (const [name, line] of [
    // What Google's free tier costs is what it may do with what's sent, so its line says so.
    [
      'A free Gemini key',
      'Make one on Google’s page and paste it here. Google may use what you send.',
    ],
    [
      'Chrome’s built-in AI',
      'Free, on this computer, for small tasks. Chrome downloads it to this computer once.',
    ],
    ['A model on this computer', 'For Ollama, LM Studio and others.'],
    ['Your own key', 'From OpenAI, Anthropic or another company.'],
  ] as const) {
    await expect(card(page, name).getByText(line, { exact: true })).toBeVisible();
  }
});

for (const [name, says] of [
  [PLAN, 'You can see and manage that usage in your ChatGPT settings.'],
  [FREE, 'It passes free requests to the AI companies your OpenRouter privacy settings allow'],
] as const) {
  test(`“How this works” says where what’s sent goes, and folds away again: ${name}`, async ({
    page,
    extensionId,
  }) => {
    await openAiStep(page, extensionId);
    const more = card(page, name).getByRole('button', { name: 'How this works' });
    const answer = card(page, name).getByText(says);

    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(answer).toBeHidden();
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(answer).toBeVisible();
    // From the keyboard too: the button keeps focus and Enter folds it away.
    await page.keyboard.press('Enter');
    await expect(answer).toBeHidden();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
  });
}

test('connects OpenRouter in place: its page in a tab, the key kept, a free model answering', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  await openAiStep(page, extensionId);
  const opened = context.waitForEvent('page');
  await card(page, FREE).getByRole('button', { name: 'Connect OpenRouter' }).click();
  const signIn = await opened;

  await expect(title(page)).toHaveText('it works.');
  await expect.poll(() => signIn.isClosed()).toBe(true);
  const asked = openRouter.seen.signIns[0];
  expect(asked?.get('key_label')).toBe('fillfree');
  expect(asked?.get('callback_url')).toMatch(/^http:\/\/localhost:\d+\/callback$/);
  expect(openRouter.seen.exchanges).toBe(1);
  expect(openRouter.seen.chats).toEqual(['heron/lark-70b:free']);
  // The key is in the secret store under the connection, and never in settings.
  expect(
    await readStore(page, 'fillfree-secrets', 'secrets', 'provider:openrouter-free:api-key'),
  ).toMatchObject({ value: STAND_IN_KEY });
  const connections = await storedSetting(page, 'aiConnections');
  expect(connections).toEqual([
    expect.objectContaining({
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
    }),
  ]);
  expect(JSON.stringify(connections)).not.toContain(STAND_IN_KEY);
  // The step is done: it says which AI and that they read what it writes, the ways give way to
  // "Continue", and the title has the keyboard, so Enter goes on.
  await expect(
    page.getByText(
      'fillfree now uses OpenRouter’s free models. You read every word before it goes.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(ways(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Go on without AI' })).toHaveCount(0);
  await expect(goesOn(page)).toBeVisible();
  await expect(title(page)).toBeFocused();
  expect(await storedSetting(page, 'onboardingDone')).toContain('ai');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/profile$/);
});

test('in settings, the free AI is tested, switched away from and back to, and removed with its key', async ({
  page,
  extensionId,
  openRouter,
}) => {
  await openAiStep(page, extensionId);
  await signInOn(card(page, FREE));
  await expect(title(page)).toHaveText('it works.');

  await livesInSettings(page, extensionId, {
    name: 'Free AI with OpenRouter',
    requests: () => openRouter.seen.chats.length,
  });
  // "Test it" asked the free model it was connected with.
  expect(openRouter.seen.chats.at(-1)).toBe('heron/lark-70b:free');
});

test('moves past a free model that is busy to the next one', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.busy.add('heron/lark-70b:free');
  await openAiStep(page, extensionId);
  await signInOn(card(page, FREE));

  await expect(title(page)).toHaveText('it works.');
  expect(openRouter.seen.chats).toEqual(['heron/lark-70b:free', 'wren/two-8b:free']);
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ model: 'wren/two-8b:free' }),
  ]);
});

test('says so, with its code, when every free model is busy, and stays signed in to try again', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.busy.add('heron/lark-70b:free');
  openRouter.busy.add('wren/two-8b:free');
  await openAiStep(page, extensionId);
  await signInOn(card(page, FREE));

  await expect(title(page)).toHaveText('you’re in.');
  await expect(title(page)).toBeFocused();
  await expect(said(page, 'OpenRouter’s free models are busy right now.')).toBeVisible();
  const report = page.getByRole('link', { name: 'Report it' });
  await expect(report.locator('..')).toHaveText('E227 · Report it');
  // Signed in is signed in: what's left is OpenRouter's to do, so nothing holds them here.
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: 'openrouter-free' }),
  ]);
  await expect(goesOn(page)).toBeVisible();

  // The report is on the dashboard, in a tab of its own: setup has none, and stays as it was.
  const opened = page.context().waitForEvent('page');
  await report.click();
  const reportTab = await opened;
  await expect(reportTab).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html#/report?code=E227&step=ai`,
  );
  await expect(reportTab.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(
    'Report a problem',
  );
  await expect(
    reportTab.getByRole('region', { name: 'What goes' }).getByRole('paragraph'),
  ).toContainText('Error code: E227');

  // Once one is free, trying now asks a model, and no one signs in again.
  openRouter.busy.clear();
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect(title(page)).toHaveText('it works.');
  expect(openRouter.seen.signIns).toHaveLength(1);
});

test('doesn’t say it works of one that hasn’t answered yet, once they stop trying it', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.busy.add('heron/lark-70b:free');
  openRouter.busy.add('wren/two-8b:free');
  await openAiStep(page, extensionId);
  await signInOn(card(page, FREE));
  const again = page.getByRole('button', { name: 'Try now' });
  await expect(again).toBeVisible();
  // The next try isn't answered, so there's something to stop.
  await page.route(/\/chat\/completions$/, () => undefined);
  await again.click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(title(page)).toHaveText('your AI is connected.');
});

test("says so when the person says no on OpenRouter's page, and keeps nothing", async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.person.declines = true;
  await openAiStep(page, extensionId);
  await signInOn(card(page, FREE));

  await expect(said(page, 'Nothing was connected.')).toBeVisible();
  await expect(title(page)).toBeFocused();
  // Saying no was the person's choice, not a failure: it has no code, and nothing to report.
  await expect(page.getByRole('link', { name: 'Report it' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.getByRole('button', { name: 'Pick another way' }).click();
  await expect(ways(page)).toHaveText([PLAN, CLAUDE, FREE]);
  await expect(title(page)).toBeFocused();
  expect(openRouter.seen.exchanges).toBe(0);
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});

test('stops a sign-in the person leaves, and closes its tab', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  openRouter.person.waits = true;
  await openAiStep(page, extensionId);
  const opened = context.waitForEvent('page');
  await card(page, FREE).getByRole('button', { name: 'Connect OpenRouter' }).click();
  const signIn = await opened;

  await expect(title(page)).toHaveText('sign in on their page.');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Sign in on OpenRouter’s page' }),
  ).toHaveAttribute('aria-current', 'step');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => signIn.isClosed()).toBe(true);
  await expect(title(page)).toHaveText('pick your AI.');
  await expect(title(page)).toBeFocused();
  await expect(ways(page)).toHaveText([PLAN, CLAUDE, FREE]);
  expect(openRouter.seen.exchanges).toBe(0);
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});

test('shows what is already connected, and continues', async ({ page, extensionId }) => {
  await openAiStep(page, extensionId);
  await connectAis(page, [FREE_AI]);
  await page.reload();

  await expect(title(page)).toHaveText('your AI is connected.');
  await expect(page.getByText(/^fillfree now uses OpenRouter’s free models\./)).toBeVisible();
  // What to choose was for choosing.
  await expect(ways(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Go on without AI' })).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/profile$/);
});

for (const { says, where, connection } of [
  {
    says: 'fillfree now uses llama-fixture, on this computer.',
    where: 'A model on this computer',
    connection: {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-fixture',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { ...CAPABLE, contextTokens: 8000 },
    },
  },
  {
    says: 'fillfree now uses gemini-lark, with your Gemini key.',
    where: 'A free Gemini key',
    connection: { id: 'gemini', kind: 'gemini', model: 'gemini-lark', capabilities: CAPABLE },
  },
] as const) {
  test(`says which AI was connected another way, and marks it among the other ways: ${where}`, async ({
    page,
    extensionId,
  }) => {
    await openAiStep(page, extensionId);
    await connectAis(page, [connection]);
    await page.reload();

    await expect(title(page)).toHaveText('your AI is connected.');
    await expect(page.getByText(says)).toBeVisible();
    await expect(goesOn(page)).toBeVisible();
    // An AI is connected, so the step is done, though it wasn't connected here.
    await expect.poll(() => storedSetting(page, 'onboardingDone')).toContain('ai');

    await page.getByRole('button', { name: 'Use something else' }).click();
    await otherWays(page).click();
    await expect(card(page, where)).toContainText('Connected');
  });
}

test('“Use something else” shows the ways again, the one in use marked, and “Keep the one you have” goes back', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  await connectAis(page, [FREE_AI]);
  await page.reload();

  await page.getByRole('button', { name: 'Use something else' }).click();
  await expect(title(page)).toHaveText('pick your AI.');
  await expect(title(page)).toBeFocused();
  // In the same order, the one in use by its name.
  await expect(ways(page)).toHaveText([PLAN, CLAUDE, 'Free AI with OpenRouter']);
  await expect(card(page, 'Free AI with OpenRouter')).toContainText(
    'Connected using its free models',
  );
  // They have one, so going on without isn't what's offered, and Enter doesn't leave the choice.
  await expect(page.getByRole('button', { name: 'Go on without AI' })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/ai$/);

  await page.getByRole('button', { name: 'Keep the one you have' }).click();
  await expect(title(page)).toHaveText('your AI is connected.');
  await expect(title(page)).toBeFocused();
  await expect(goesOn(page)).toBeVisible();
});

test('a model on this computer and a key of their own each list what they take, and open its page', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  await otherWays(page).click();

  // React Aria names the menu by the button that opens it.
  await card(page, 'Your own key').getByRole('button', { name: 'Paste a key' }).click();
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'OpenAI',
    'Anthropic',
    'OpenRouter',
    'Your endpoint',
  ]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await card(page, 'A model on this computer').getByRole('button', { name: 'Connect it' }).click();
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'Ollama',
    'LM Studio',
    'Your local model server',
  ]);
  // From the keyboard: down to the first, then Enter.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/connect\/ollama$/);
  await expect(page.getByRole('heading', { name: 'Connect Ollama' })).toBeVisible();
});

test('the whole step is in the window, each button beside its words, and nothing runs past a phone', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAiStep(page, extensionId, 'downloadable');
  await settled(page);
  const boxOf = async (element: ReturnType<typeof card>) => {
    const box = await element.boundingBox();
    if (box === null) throw new Error('It isn’t on screen.');
    return { ...box, right: box.x + box.width, foot: box.y + box.height };
  };
  const rows = [
    await boxOf(card(page, PLAN)),
    await boxOf(card(page, CLAUDE)),
    await boxOf(card(page, FREE)),
  ];
  for (const [index, row] of rows.slice(1).entries()) {
    const above = rows[index];
    if (above === undefined) throw new Error('A row is missing.');
    expect(row.x).toBeCloseTo(above.x, 0);
    expect(row.width).toBeCloseTo(above.width, 0);
    // One panel: each row starts where the one above it ends.
    expect(row.y).toBeGreaterThanOrEqual(above.foot);
  }
  for (const [name, button] of [
    [PLAN, 'Continue with ChatGPT'],
    [CLAUDE, 'Continue with Claude'],
    [FREE, 'Connect OpenRouter'],
  ] as const) {
    const words = await boxOf(card(page, name).getByRole('heading').locator('..'));
    const press = await boxOf(card(page, name).getByRole('button', { name: button }));
    expect(press.x, name).toBeGreaterThanOrEqual(words.right);
    expect(press.y, name).toBeLessThan(words.foot);
  }
  await expect(page.getByText('Your AI reads your resume once')).toBeInViewport({ ratio: 1 });

  // The others two by two, each row's buttons on one line.
  await otherWays(page).click();
  await settled(page);
  const others = await Promise.all(
    (
      [
        ['A free Gemini key', 'Use a Gemini key'],
        ['Chrome’s built-in AI', 'Download it'],
        ['A model on this computer', 'Connect it'],
        ['Your own key', 'Paste a key'],
      ] as const
    ).map(async ([name, button]) => ({
      name,
      box: await boxOf(card(page, name)),
      press: await boxOf(card(page, name).getByRole('button', { name: button })),
    })),
  );
  for (const [left, right] of [others.slice(0, 2), others.slice(2)]) {
    if (left === undefined || right === undefined) throw new Error('A card is missing.');
    expect(right.box.y, right.name).toBeCloseTo(left.box.y, 0);
    expect(right.box.x, right.name).toBeGreaterThan(left.box.right);
    expect(right.press.foot, right.name).toBeCloseTo(left.press.foot, 0);
  }
  await expect(page.getByRole('button', { name: 'Back to the first ones' })).toBeInViewport({
    ratio: 1,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  for (const back of [true, false]) {
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over).toBe(0);
    if (back) await page.getByRole('button', { name: 'Back to the first ones' }).click();
  }
});

test('a way this computer can’t use has nothing to connect, and says what it needs under its words', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  await otherWays(page).click();
  const chrome = card(page, 'Chrome’s built-in AI');
  const needs = chrome.getByRole('button', { name: 'What it needs' });
  await expect(chrome).toContainText('This computer can’t run it.');
  await expect(chrome.getByRole('button')).toHaveText(['What it needs']);
  await needs.click();
  await expect(chrome.getByText(/^Windows 10 or 11/)).toBeVisible();
  await needs.click();
  await expect(chrome.getByText(/^Windows 10 or 11/)).toBeHidden();
});

test('Enter on a menu opened with the pointer stays on the step', async ({ page, extensionId }) => {
  await openAiStep(page, extensionId);
  await connectAis(page, [FREE_AI]);
  await page.reload();
  await page.getByRole('button', { name: 'Use something else' }).click();
  await otherWays(page).click();
  await card(page, 'Your own key').getByRole('button', { name: 'Paste a key' }).click();
  // Opened with the pointer, the menu holds focus itself, with no item picked yet.
  await expect(page.getByRole('menu')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page).toHaveURL(/#\/ai$/);
});
