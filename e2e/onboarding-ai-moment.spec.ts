import type { Page, Route } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { signInOn, startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { putSetting } from './onboarding-steps';

/*
 * The AI step's medium moment (SPEC 4.1): when an AI connects on this visit, the step's segment
 * fills from the left and the title says so, "connected." sweeping in on the highlighter. Against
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

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const CONNECTED = 'your AI is connected.';

const connectOpenRouter = async (page: Page) => {
  await signInOn(page.getByRole('group', { name: 'Not paying?' }));
  await expect(title(page)).toHaveText(CONNECTED);
};

/** The "Your AI" segment in the bar: the second of six. */
const aiSegment = (page: Page) => page.getByRole('banner').locator('[data-state]').nth(1);

/** What of the moment is on the step: the segment filling, and "connected." sweeping in. */
async function momentOn(page: Page) {
  await expect(title(page)).toHaveText(CONNECTED);
  return {
    fills: await aiSegment(page).evaluate(
      (segment) => 'filling' in (segment as HTMLElement).dataset,
    ),
    sweeps: (await title(page).locator('[data-sweep]').count()) > 0,
  };
}

const PLAYS = { fills: true, sweeps: true };
const STILL = { fills: false, sweeps: false };

test('an AI connected here plays the moment, and coming back later shows it still', async ({
  page,
  extensionId,
}) => {
  await openAiStep(page, extensionId);
  await connectOpenRouter(page);
  expect(await momentOn(page)).toEqual(PLAYS);

  await page.keyboard.press('Enter');
  // The next step on screen, not only in the address: going back before the page has followed
  // the address leaves it reading the AI step twice, which no person can do.
  await expect(title(page)).not.toHaveText(CONNECTED);
  await expect(title(page)).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: CONNECTED })).toBeFocused();
  expect(await momentOn(page)).toEqual(STILL);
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
  expect(await momentOn(page)).toEqual(PLAYS);
  await expect(page.getByText(/^fillfree now uses llama-local, on this computer\./)).toBeVisible();
});

test('an AI connected before plays nothing, and one connected now plays all but the segment', async ({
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
  await expect(title(page)).toBeFocused();
  expect(await momentOn(page)).toEqual(STILL);
  await expect(aiSegment(page)).toHaveAttribute('data-state', 'current');

  // The step was done already, so its segment stays as it is; the new one is still news.
  await page.getByRole('button', { name: 'Use something else' }).click();
  await connectOpenRouter(page);
  expect(await momentOn(page)).toEqual({ ...PLAYS, fills: false });
});

test('with reduced motion the moment is its last frame at once, with the same words', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAiStep(page, extensionId);
  await connectOpenRouter(page);

  // Nothing of the title or the segment is part way: what moves is off.
  const moving = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((each) => each instanceof CSSAnimation && each.playState === 'running').length,
  );
  expect(moving).toBe(0);
  await expect(page.getByText(/^fillfree now uses OpenRouter’s free models\./)).toBeVisible();
});
