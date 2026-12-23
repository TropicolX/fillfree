import type { Page, Route } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { signInOn, startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { putSetting } from './onboarding-steps';

/*
 * The AI step's medium moment (SPEC 4.1): when an AI connects on this visit, the step's segment
 * fills from the left, the card's check pops and "Connected" sweeps in on the highlighter. Against
 * a stand-in for openrouter.ai, and one for Ollama routed in the page. The build grants both sites,
 * as the person's "Allow" would.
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
// Its tests are of the motion itself, which the rest run without (playwright.config.ts).
test.use({ grantedSites: OPENROUTER_SITES, reducedMotion: 'no-preference' });

const OPENROUTER = 'Free AI with OpenRouter';

async function openAiStep(page: Page, extensionId: string) {
  // Chrome’s built-in AI can't run here, so its card is the same in every run.
  await page.addInitScript(() => {
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve('unavailable'),
        create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
      },
    });
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

const connectOpenRouter = async (page: Page) => {
  const card = page.getByRole('group', { name: OPENROUTER });
  await signInOn(card);
  await expect(card).toContainText('Connected using its free models');
};

/** The "your ai" segment in the bar: the second of six. */
const aiSegment = (page: Page) => page.getByRole('banner').locator('[data-state]').nth(1);

/** What of the moment is on the step: the segment filling, and on `title`'s card the check
 * popping and "Connected" sweeping in. */
async function momentOn(page: Page, title: string) {
  const card = page.getByRole('group', { name: title });
  await expect(card).toContainText('Connected');
  return {
    fills: await aiSegment(page).evaluate(
      (segment) => segment.firstElementChild?.getAnimations().length ?? 0,
    ),
    pops: await card
      .locator('span[aria-hidden="true"]:has(svg)')
      .evaluate((check) => check.getAnimations().length),
    sweeps: await card
      .getByText('Connected', { exact: true })
      .evaluate((word) => word.hasAttribute('data-sweep')),
  };
}

/**
 * The words the title's highlighter sweeps from here on, as each sweep starts. What it draws to
 * sweep is gone once it's done, so a look afterwards can come too late to see one.
 */
async function titleSweeps(page: Page): Promise<string[]> {
  const swept: string[] = [];
  await page.exposeFunction('titleSwept', (word: string) => {
    swept.push(word);
  });
  await page.evaluate(() => {
    const { titleSwept } = globalThis as unknown as { titleSwept: (word: string) => void };
    document.addEventListener('animationstart', ({ target }) => {
      if (target instanceof Element && target.matches('h1 [data-sweep]'))
        titleSwept(target.textContent);
    });
  });
  return swept;
}

const PLAYS = { fills: 1, pops: 1, sweeps: true };
const STILL = { fills: 0, pops: 0, sweeps: false };

test('an AI connected here plays the moment, and coming back later shows it still', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  // "ai." swept in first, as a person reads before choosing: the sweep that's done can't carry on.
  await expect(page.locator('h1 [data-sweep] > [aria-hidden="true"]')).toHaveCount(0);
  const swept = await titleSweeps(page);
  await connectOpenRouter(page);
  expect(await momentOn(page, OPENROUTER)).toEqual(PLAYS);
  // The title says it's done, as the pin step's does once pinned, "connected." sweeping in.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your ai is connected.');
  await expect.poll(() => swept).toEqual(['connected.']);

  await page.keyboard.press('Enter');
  // The profile step on screen, not only in the address: going back before the page has followed
  // the address leaves it reading the AI step twice, which no person can do.
  await expect(page.getByRole('heading', { level: 1, name: 'your profile.' })).toBeFocused();
  await page.goBack();
  await expect(
    page.getByRole('heading', { level: 1, name: 'your ai is connected.' }),
  ).toBeFocused();
  expect(await momentOn(page, OPENROUTER)).toEqual(STILL);
  await expect(page.locator('h1 [data-sweep]')).toHaveCount(0);
  // Finished on an earlier visit, the step on screen is marked as where the person is.
  await expect(aiSegment(page)).toHaveAttribute('data-state', 'current');
});

test('an AI connected on a connect page plays it on the way back to the step', async ({
  page,
  extensionId,
}) => {
  await page.route('http://localhost:11434/**', (route: Route) =>
    route.request().url().endsWith('/models')
      ? route.fulfill({ json: { data: [{ id: 'llama-local' }] } })
      : route.fulfill({
          json: {
            model: 'llama-local',
            choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
          },
        }),
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/ollama`);
  await page.getByRole('button', { name: 'Find its models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'llama-local' }).click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: 'Ollama is connected.' })).toBeVisible();

  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/#\/ai$/);
  expect(await momentOn(page, 'Ollama')).toEqual(PLAYS);
});

test('an AI connected before plays nothing, and one connected now plays only its card', async ({
  page,
  extensionId,
}) => {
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
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await momentOn(page, 'Ollama')).toEqual(STILL);
  await expect(aiSegment(page)).toHaveAttribute('data-state', 'current');

  // The step was done already, so its segment stays as it is; the new card has its moment. The
  // other ways are folded under "Use a different AI" once one is connected.
  await page.getByRole('button', { name: 'Use a different AI' }).click();
  await connectOpenRouter(page);
  expect(await momentOn(page, OPENROUTER)).toEqual({ ...PLAYS, fills: 0 });
});

test('with reduced motion the moment is its last frame at once, with the same words', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAiStep(page, extensionId);
  await connectOpenRouter(page);

  const fill = aiSegment(page).locator('span');
  await expect(fill).toHaveCount(1);
  expect(await fill.evaluate((element) => getComputedStyle(element).transform)).toBe('none');
  expect(await momentOn(page, OPENROUTER)).toEqual({ fills: 0, pops: 0, sweeps: true });
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'OpenRouter connected. fillfree is using its free models.' }),
  ).toHaveCount(1);
});
