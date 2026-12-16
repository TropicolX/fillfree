import type { Locator, Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import {
  signInOn,
  STAND_IN_KEY,
  startMockOpenRouter,
  type MockOpenRouter,
} from './mock-openrouter';
import { putSetting, settled, storedSetting } from './onboarding-steps';
import { livesInSettings } from './provider-life';
import { readStore } from './storage';

/*
 * Onboarding's AI step (SPEC 4.1, step 2), with OpenRouter connecting in place against a stand-in
 * for openrouter.ai: SPEC 2.3's "free AI in one click". Chromium can't answer its own permission
 * prompt in a test, so this loads a build whose manifest already grants OpenRouter's sites, as the
 * person's "Allow" would. Chrome's built-in AI is a stand-in, in the state each test needs, so its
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

/** What Chrome's built-in AI is like here: none at all, or what its `availability()` says. */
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

const card = (page: Page, title: string) => page.getByRole('group', { name: title });

/** "More ways" card's button, which opens the other ways in. */
const moreWays = (page: Page) =>
  card(page, 'More ways').getByRole('button', { name: 'Choose one' });

test('offers the ways in, in order, and goes on without an AI', async ({ page, extensionId }) => {
  await openAiStep(page, extensionId);

  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Your ChatGPT plan',
    'Free AI with OpenRouter',
    'A free Gemini key',
    "Chrome's built-in AI",
    'No AI for now',
    // Providers 4 and 5, the grid's last card.
    'More ways',
  ]);
  // Where what's sent goes is on OpenRouter's card before anything is sent (SPEC 2.3).
  await expect(card(page, 'Free AI with OpenRouter')).toContainText(
    'Free models may keep what you send.',
  );
  // Nothing to continue with yet: the way on is "No AI for now".
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Go on without AI' }).click();
  await expect(page).toHaveURL(/#\/profile$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('ai');
});

test('its lead says what an AI is for, in the practice run’s own question, and the cards say which to pick', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  // The question the practice run asks, where a reason to want a job would have to be made up.
  await expect(
    page.getByText(
      'Your AI writes the answers that need words, like what you’re looking for in your next ' +
        'role. You can change it any time.',
      { exact: true },
    ),
  ).toBeVisible();
  // SPEC 2.3's order as advice, on the cards it names: the plan they pay for, else free models.
  await expect(card(page, 'Your ChatGPT plan').getByText('Paying for ChatGPT?')).toBeVisible();
  await expect(card(page, 'Free AI with OpenRouter').getByText('Not paying?')).toBeVisible();
});

test('each way in says what it is and what it costs, in one plain line, and no AI says what still works', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId, 'downloadable');
  for (const [title, line] of [
    ['Your ChatGPT plan', 'Paying for ChatGPT? Use the Plus or Pro plan you already have.'],
    [
      'Free AI with OpenRouter',
      'Not paying? Free models with a free OpenRouter account. No card needed.',
    ],
    ['A free Gemini key', "Free from Google. You copy a key from Google's site."],
    [
      "Chrome's built-in AI",
      'Free, on this computer, for small tasks. Chrome downloads it to this computer once.',
    ],
    ['No AI for now', 'fillfree still fills everything it knows and asks you the rest.'],
  ] as const) {
    await expect(card(page, title).getByText(line, { exact: true })).toBeVisible();
  }
});

test('"How this works" says where free requests go, and folds away again', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  const openRouterCard = card(page, 'Free AI with OpenRouter');
  const more = openRouterCard.getByRole('button', { name: 'How this works' });
  const answer = openRouterCard.getByText(/^OpenRouter passes free requests/);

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

/** The lines some words of a card take, by where each line's part of them starts. */
const linesTaken = (page: Page, title: string, words: string) =>
  card(page, title).evaluate((element, words) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(words) ?? -1;
      if (at < 0) continue;
      const said = document.createRange();
      said.setStart(node, at);
      said.setEnd(node, at + words.length);
      return new Set([...said.getClientRects()].map((line) => Math.round(line.top))).size;
    }
    throw new Error(`Nothing in the card says ${words}.`);
  }, words);

test('a card’s note keeps its sentence whole, its “How this works” after it', async ({
  page,
  extensionId,
}) => {
  // The step's first view, OpenRouter's card a third of the row.
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAiStep(page, extensionId);
  const sentence = 'Free models may keep what you send.';
  expect(await linesTaken(page, 'Free AI with OpenRouter', sentence)).toBe(1);

  // Connected, and the window narrower, the note half the card.
  await page.setViewportSize({ width: 760, height: 900 });
  await putSetting(page, 'aiConnections', [
    {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  ]);
  await page.reload();
  await expect(card(page, 'Free AI with OpenRouter')).toContainText('using its free models');
  expect(await linesTaken(page, 'Free AI with OpenRouter', sentence)).toBe(1);
});

test('connects OpenRouter in place: its page in a tab, the key kept, a free model answering', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  await openAiStep(page, extensionId);
  const openRouterCard = card(page, 'Free AI with OpenRouter');
  const opened = context.waitForEvent('page');
  await openRouterCard.getByRole('button', { name: 'Connect OpenRouter' }).click();
  const signIn = await opened;

  await expect(openRouterCard).toContainText('Connected using its free models');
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
  // The step is done, "No AI for now" has gone, the ways not chosen have folded away, and continue
  // has focus for Enter.
  await expect(page.getByRole('heading', { name: 'No AI for now' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Free AI with OpenRouter']);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeFocused();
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
  const openRouterCard = card(page, 'Free AI with OpenRouter');
  await signInOn(openRouterCard);
  await expect(openRouterCard).toContainText('Connected using its free models');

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
  await signInOn(card(page, 'Free AI with OpenRouter'));

  await expect(card(page, 'Free AI with OpenRouter')).toContainText('Connected');
  expect(openRouter.seen.chats).toEqual(['heron/lark-70b:free', 'wren/two-8b:free']);
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ model: 'wren/two-8b:free' }),
  ]);
});

test('says so, with its code, when every free model is busy, and keeps nothing', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.busy.add('heron/lark-70b:free');
  openRouter.busy.add('wren/two-8b:free');
  await openAiStep(page, extensionId);
  const openRouterCard = card(page, 'Free AI with OpenRouter');
  await signInOn(openRouterCard);

  await expect(
    openRouterCard.getByText("OpenRouter's free models are busy right now. Try again in a minute."),
  ).toBeVisible();
  const report = openRouterCard.getByRole('link', { name: 'Report it' });
  await expect(report.locator('..')).toHaveText('Code E227 · Report it');
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();

  // The report is on the dashboard, in a tab of its own: setup has none, and stays as it was.
  const opened = page.context().waitForEvent('page');
  await report.click();
  const reportTab = await opened;
  await expect(reportTab).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html#/report?code=E227&step=ai`,
  );
  await expect(reportTab.getByRole('heading', { level: 1 })).toHaveText('Report a problem');
  await expect(
    reportTab.getByRole('region', { name: 'What goes' }).getByRole('paragraph'),
  ).toContainText('Error code: E227');
  await expect(openRouterCard.getByRole('button', { name: 'Connect OpenRouter' })).toBeVisible();
});

test("says so when the person says no on OpenRouter's page, and keeps nothing", async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.person.declines = true;
  await openAiStep(page, extensionId);
  const openRouterCard = card(page, 'Free AI with OpenRouter');
  await signInOn(openRouterCard);

  const said = openRouterCard.getByText(
    'Nothing was connected. You can try again whenever you like.',
  );
  await expect(said).toBeVisible();
  // Saying no was the person's choice, not a failure: it reads like the card's line, not in red.
  const colourOf = (text: typeof said) =>
    text.evaluate((element) => getComputedStyle(element).color);
  // The line itself, not its "Not paying?", which is set darker.
  const line = openRouterCard.getByText(/Free models with a free OpenRouter account/);
  expect(await colourOf(said)).toBe(await colourOf(line));
  await expect(openRouterCard.getByRole('button', { name: 'Connect OpenRouter' })).toBeFocused();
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
  const openRouterCard = card(page, 'Free AI with OpenRouter');
  const opened = context.waitForEvent('page');
  await openRouterCard.getByRole('button', { name: 'Connect OpenRouter' }).click();
  const signIn = await opened;

  await expect(openRouterCard).toContainText(
    "Finish on OpenRouter's page, in the tab fillfree opened.",
  );
  await openRouterCard.getByRole('button', { name: 'stop' }).click();
  await expect.poll(() => signIn.isClosed()).toBe(true);
  await expect(openRouterCard.getByRole('button', { name: 'Connect OpenRouter' })).toBeFocused();
  expect(openRouter.seen.exchanges).toBe(0);
  expect(await storedSetting(page, 'aiConnections')).toBeUndefined();
});

test('shows what is already connected, and continues', async ({ page, extensionId }) => {
  await openAiStep(page, extensionId);
  await putSetting(page, 'aiConnections', [
    {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  ]);
  await page.reload();

  const connected = card(page, 'Free AI with OpenRouter');
  await expect(connected).toContainText('Connected using its free models');
  // Once it's the one in use, its line says what it is; who it's for was for choosing.
  await expect(
    connected.getByText('Free models with a free OpenRouter account. No card needed.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(connected.getByText('Not paying?')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No AI for now' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/profile$/);
});

test('gives a connection made another way a card of its own', async ({ page, extensionId }) => {
  await openAiStep(page, extensionId);
  await putSetting(page, 'aiConnections', [
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-fixture',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await page.reload();

  const ollama = card(page, 'Ollama');
  await expect(ollama).toContainText('The model llama-fixture');
  await expect(ollama).toContainText('Connected on this computer');
  await expect(page.getByRole('heading', { name: 'No AI for now' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  // An AI is connected, so the step is done, though it wasn't connected here.
  await expect.poll(() => storedSetting(page, 'onboardingDone')).toContain('ai');
});

/** Where the first line holding `text` sits in an element: the foot of its first letter's box. */
const lineOf = (page: Page, title: string, text: string) =>
  card(page, title).evaluate((element, text) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(text) ?? -1;
      if (at < 0) continue;
      const letter = document.createRange();
      letter.setStart(node, at);
      letter.setEnd(node, at + 1);
      return letter.getBoundingClientRect().bottom;
    }
    throw new Error(`Nothing in the card says ${text}.`);
  }, text);

/** How many lines a card's note runs to, where its furthest line ends, and the card's content edge. */
const endOf = (page: Page, title: string, text: string) =>
  card(page, title).evaluate((element, text) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const note = node.parentElement;
      if (note === null || !(node.textContent ?? '').includes(text)) continue;
      // Its words' own boxes, the link's included, not the link's padded box.
      const rects: DOMRect[] = [];
      const words = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
      for (let each = words.nextNode(); each !== null; each = words.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(each);
        rects.push(...[...range.getClientRects()].filter(({ width }) => width > 0));
      }
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        lines: new Set(rects.map(({ bottom }) => Math.round(bottom))).size,
        end: Math.max(...rects.map(({ right }) => right)),
        edge: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
      };
    }
    throw new Error(`Nothing in the card says ${text}.`);
  }, text);

/** Where each element's left edge sits, from the card's, so a scroll of the page doesn't count. */
const placesIn = async (card: Locator, ...elements: Locator[]) => {
  const [from, ...boxes] = await Promise.all([card, ...elements].map((each) => each.boundingBox()));
  if (from == null || boxes.some((box) => box == null)) throw new Error('The card isn’t drawn.');
  return boxes.map((box) => (box?.x ?? 0) - from.x);
};

const NOTED = [
  {
    title: 'Free AI with OpenRouter',
    inUse: 'using its free models',
    note: 'Free models may keep what you send.',
    more: 'How this works',
    connection: {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  },
  {
    title: 'A free Gemini key',
    inUse: 'with your key',
    note: 'Google may use what you send',
    more: undefined,
    connection: {
      id: 'gemini',
      kind: 'gemini',
      model: 'gemini-stand-in',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  },
] as const;

for (const { title, inUse, note, more, connection } of NOTED) {
  test(`the AI in use has the row to itself once the others fold away, its note to the right on its “Connected” line: ${title}`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAiStep(page, extensionId);
    await putSetting(page, 'aiConnections', [connection]);
    await page.reload();
    const chosen = card(page, title);
    await expect(chosen).toContainText(inUse);
    const [grid, box, heading, said] = await Promise.all([
      page.locator('[data-folded]').boundingBox(),
      chosen.boundingBox(),
      chosen.getByRole('heading').boundingBox(),
      chosen.getByText(note).boundingBox(),
    ]);
    if (grid === null || box === null || heading === null || said === null) {
      throw new Error('The card isn’t drawn.');
    }
    // Not a third of the row with the rest of it empty.
    expect(Math.abs(box.width - grid.width)).toBeLessThanOrEqual(1);
    // What it is on the left, what happens to what's sent on the right.
    expect(said.x).toBeGreaterThan(heading.x + box.width / 2 - 40);
    // Level with "Connected", not floating between it and the line above: the same type, so the
    // same foot.
    const [connectedAt, noteAt] = [
      await lineOf(page, title, inUse),
      await lineOf(page, title, note),
    ];
    expect(Math.abs(noteAt - connectedAt)).toBeLessThanOrEqual(0.5);
    // At its half's end: a note on one line ends at the card's content edge, under the check, not
    // short of it, lined up with nothing; a longer one fills the half and runs no further.
    const { lines, end, edge } = await endOf(page, title, note);
    if (lines === 1) expect(Math.abs(end - edge)).toBeLessThanOrEqual(1);
    else expect(end).toBeLessThanOrEqual(edge + 0.5);
    // Its longer words, opened, wrap in the note's width and don't set it: the line and the button
    // just pressed stay where they were, under the pointer.
    if (more !== undefined) {
      const button = chosen.getByRole('button', { name: more });
      const before = await placesIn(chosen, chosen.getByText(note), button);
      await button.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      const after = await placesIn(chosen, chosen.getByText(note), button);
      for (const [index, x] of before.entries()) {
        expect(Math.abs((after[index] ?? Infinity) - x)).toBeLessThanOrEqual(0.5);
      }
    }
  });
}

test('an AI in use with no note keeps one column across its row, nothing squeezed into half', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAiStep(page, extensionId);
  await putSetting(page, 'aiConnections', [
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-fixture',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await page.reload();
  const chosen = card(page, 'Ollama');
  await expect(chosen).toContainText('Connected on this computer');
  const [grid, box, head] = await Promise.all([
    page.locator('[data-folded]').boundingBox(),
    chosen.boundingBox(),
    // The card's title and line together, the block the two-column layout would halve.
    chosen.getByRole('heading').locator('..').boundingBox(),
  ]);
  if (grid === null || box === null || head === null) throw new Error('The card isn’t drawn.');
  expect(Math.abs(box.width - grid.width)).toBeLessThanOrEqual(1);
  // Its words have the card's width to run in, not the left half beside a blank one.
  expect(head.width).toBeGreaterThan(box.width * 0.8);
});

test('"More ways" lists the other ways in, by kind, and opens each one\'s page', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);

  await moreWays(page).click();
  // React Aria names the menu by the button that opens it.
  const menu = page.getByRole('menu', { name: 'Choose one' });
  await expect(
    menu.getByRole('group', { name: 'A model on this computer' }).getByRole('menuitem'),
  ).toHaveText(['Ollama', 'LM Studio', 'Your local model server']);
  await expect(menu.getByRole('group', { name: 'Your own key' }).getByRole('menuitem')).toHaveText([
    'OpenAI',
    'Anthropic',
    'Gemini',
    'OpenRouter',
    'Your endpoint',
  ]);
  // From the keyboard: down to the first way in, then Enter.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/connect\/ollama$/);
  await expect(page.getByRole('heading', { name: 'Connect Ollama' })).toBeVisible();
});

test('"More ways" is the grid’s last card, beside the last way in, and the step fits a phone', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAiStep(page, extensionId);
  await settled(page);
  await expect(card(page, 'More ways')).toContainText('A model on this computer, or your own key.');
  // At the reference's 1440, it fills the cell after "No AI for now".
  const last = await card(page, 'No AI for now').boundingBox();
  const more = await card(page, 'More ways').boundingBox();
  if (last === null || more === null) throw new Error('A card isn’t on screen.');
  expect(more.y).toBeCloseTo(last.y, 0);
  expect(more.height).toBeCloseTo(last.height, 0);
  expect(more.x).toBeGreaterThan(last.x + last.width);
  // On a phone, nothing runs past the side of the page.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('each card’s button stands at its foot, a row’s on one line, with what’s sent said above it', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAiStep(page, extensionId, 'downloadable');
  await settled(page);
  // Each card's own button, its last, by the row the card is in.
  const rows = new Map<number, number[]>();
  for (const title of [
    'Your ChatGPT plan',
    'Free AI with OpenRouter',
    'A free Gemini key',
    "Chrome's built-in AI",
    'No AI for now',
    'More ways',
  ]) {
    const box = await card(page, title).boundingBox();
    const button = await card(page, title).getByRole('button').last().boundingBox();
    if (box === null || button === null) throw new Error(`${title} isn’t on screen.`);
    rows.set(Math.round(box.y), [...(rows.get(Math.round(box.y)) ?? []), button.y]);
  }
  expect([...rows.values()].map((tops) => tops.length)).toEqual([3, 3]);
  for (const tops of rows.values()) {
    for (const top of tops) expect(top).toBeCloseTo(tops[0] ?? 0, 0);
  }
  // What happens to what's sent is said before the button that sends it.
  for (const [title, note, action] of [
    ['Free AI with OpenRouter', 'Free models may keep what you send.', 'Connect OpenRouter'],
    [
      'A free Gemini key',
      'Google may use what you send on its free tier to improve its products, and human reviewers may read it.',
      'Set it up',
    ],
  ] as const) {
    const said = await card(page, title).getByText(note).boundingBox();
    const button = await card(page, title).getByRole('button', { name: action }).boundingBox();
    if (said === null || button === null) throw new Error(`${title} isn’t on screen.`);
    expect(said.y + said.height, title).toBeLessThanOrEqual(button.y);
  }
});

test('once an AI is connected, the ways not chosen fold under “Use a different AI”, in their places', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  await putSetting(page, 'aiConnections', [
    {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  ]);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // What's connected leads, with the way on: nothing else outweighs "Continue".
  const ways = page.getByRole('heading', { level: 2 });
  await expect(ways).toHaveText(['Free AI with OpenRouter']);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  const different = page.getByRole('button', { name: 'Use a different AI' });
  await expect(different).toHaveAttribute('aria-expanded', 'false');

  await different.click();
  await expect(different).toHaveAttribute('aria-expanded', 'true');
  // Each in its place, in SPEC 2.3's order; with an AI connected, there's no "No AI for now".
  await expect(ways).toHaveText([
    'Your ChatGPT plan',
    'Free AI with OpenRouter',
    'A free Gemini key',
    "Chrome's built-in AI",
    'More ways',
  ]);
  await different.click();
  await expect(ways).toHaveText(['Free AI with OpenRouter']);
});

test('Enter on a menu opened with the pointer stays on the step', async ({ page, extensionId }) => {
  await openAiStep(page, extensionId);
  await putSetting(page, 'aiConnections', [
    {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
  ]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Use a different AI' }).click();
  await moreWays(page).click();
  // Opened with the pointer, the menu holds focus itself, with no item picked yet.
  await expect(page.getByRole('menu', { name: 'Choose one' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('menu', { name: 'Choose one' })).toBeVisible();
  await expect(page).toHaveURL(/#\/ai$/);
});
