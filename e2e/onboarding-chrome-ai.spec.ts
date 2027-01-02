import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { livesInSettings } from './provider-life';
import { readStore } from './storage';

/*
 * Chrome’s built-in AI on onboarding's AI step (SPEC 2.3, provider 3, and 4.1's detection).
 * Playwright's Chromium has no model to run, so each test puts a stand-in for Chrome's
 * `LanguageModel` in the page before fillfree's code runs, in the state the test needs.
 */

type Availability =
  'unavailable' | 'downloadable' | 'downloading' | 'available' | 'none' | 'dropped';

async function chromeAi(page: Page, availability: Availability) {
  await page.addInitScript((initial: Availability) => {
    if (initial === 'none') {
      Reflect.deleteProperty(globalThis, 'LanguageModel');
      return;
    }
    // 'dropped': ready when the page asks, then gone when the test runs, as when space runs low.
    let state = initial === 'dropped' ? 'available' : initial;
    let dropped = initial === 'dropped';
    // How many prompts this page's model has had, for a test to read.
    const had = { prompts: 0 };
    Object.assign(globalThis, { chromeAiHad: had });
    const session = {
      prompt: () => {
        had.prompts += 1;
        return Promise.resolve('ready');
      },
      promptStreaming: () => {
        had.prompts += 1;
        return new ReadableStream<string>({
          start(controller) {
            controller.enqueue('ready');
            controller.close();
          },
        });
      },
      destroy: () => undefined,
    };
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve(state),
        create: async (options: { monitor?: (monitor: EventTarget) => void }) => {
          if (state === 'unavailable') throw new DOMException('Not supported', 'NotSupportedError');
          if (dropped) {
            dropped = false;
            state = 'downloadable';
            throw new DOMException('The model is no longer here.', 'InvalidStateError');
          }
          if (state !== 'available') {
            const monitor = new EventTarget();
            options.monitor?.(monitor);
            // It holds at 40% long enough for a test to see it.
            for (const [loaded, wait] of [
              [0, 50],
              [0.4, 600],
              [1, 0],
            ] as const) {
              monitor.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded }));
              await new Promise((resolve) => setTimeout(resolve, wait));
            }
            state = 'available';
          }
          return session;
        },
      },
    });
  }, availability);
}

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // Among the other ways, a press away.
  await page.getByRole('button', { name: 'Other ways' }).click();
};

/** Chrome's card on the AI step. */
const card = (page: Page) => page.getByRole('group', { name: 'Chrome’s built-in AI' });

/** The step saying it's in use, and for what. */
const isConnected = async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('it works.');
  await expect(
    page.getByText(/^fillfree gives Chrome’s built-in AI the small tasks, on this computer\./),
  ).toBeVisible();
};

const connections = async (page: Page) =>
  (
    (await readStore(page, 'fillfree', 'settings', 'aiConnections')) as
      { value: unknown } | undefined
  )?.value;

test('connects it when it is ready on this computer, after one small request', async ({
  page,
  extensionId,
}) => {
  await chromeAi(page, 'available');
  await open(page, extensionId);

  await card(page).getByRole('button', { name: 'Use it' }).click();

  await isConnected(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  expect(await connections(page)).toEqual([
    expect.objectContaining({ id: 'chrome-ai', kind: 'chrome-ai', model: 'gemini-nano' }),
  ]);
});

test('in settings, it is tested, switched away from and back to, and removed', async ({
  page,
  extensionId,
}) => {
  await chromeAi(page, 'available');
  await open(page, extensionId);
  await card(page).getByRole('button', { name: 'Use it' }).click();
  await isConnected(page);

  await livesInSettings(page, extensionId, {
    name: 'Chrome’s built-in AI',
    // The model is the page's own, so the count is of the page that's open: settings.
    requests: () =>
      page.evaluate(
        () => (globalThis as { chromeAiHad?: { prompts: number } }).chromeAiHad?.prompts ?? 0,
      ),
  });
});

test('downloads the model from the press, showing how far it has got, then connects', async ({
  page,
  extensionId,
}) => {
  await chromeAi(page, 'downloadable');
  await open(page, extensionId);
  await expect(card(page)).toContainText('Chrome downloads it to this computer once.');

  await card(page).getByRole('button', { name: 'Download it' }).click();

  // Followed where the cards were, its mark filling by what Chrome says is here.
  const step = page.getByRole('listitem').filter({ hasText: 'Download it to this computer' });
  await expect(step).toContainText('40% downloaded.');
  await expect(step).toHaveAttribute('aria-current', 'step');
  // The same press goes on to try it: no second button once it's here.
  await isConnected(page);
});

test("says what to do when this computer can't run it, and offers nothing to connect", async ({
  page,
  extensionId,
}) => {
  await chromeAi(page, 'unavailable');
  await open(page, extensionId);

  await expect(card(page)).toContainText('This computer can’t run it. fillfree checked for you.');
  await expect(card(page).getByRole('button')).toHaveText(['What it needs']);
  await card(page).getByRole('button', { name: 'What it needs' }).click();
  await expect(card(page)).toContainText('chrome://on-device-internals');
});

test("says where it runs when this browser doesn't have it", async ({ page, extensionId }) => {
  await chromeAi(page, 'none');
  await open(page, extensionId);

  await expect(card(page)).toContainText('It’s only in Google Chrome. fillfree checked for you.');
  await expect(card(page).getByRole('button')).toHaveText(['Where it runs']);
  await card(page).getByRole('button', { name: 'Where it runs' }).click();
  await expect(card(page)).toContainText('Google Chrome 138 or later');
});

test('gets the model again on “Try again”, if Chrome dropped it since', async ({
  page,
  extensionId,
}) => {
  await chromeAi(page, 'dropped');
  await open(page, extensionId);

  await card(page).getByRole('button', { name: 'Use it' }).click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('listitem').first()).toHaveText(
    'Download it to this computer40% downloaded.',
  );
  await isConnected(page);
});

test('asks Chrome again when the try fails, and offers the download if the model is gone', async ({
  page,
  extensionId,
}) => {
  await chromeAi(page, 'dropped');
  await open(page, extensionId);

  await card(page).getByRole('button', { name: 'Use it' }).click();

  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(await connections(page)).toBeUndefined();
  // Back among the other ways, where they were.
  await page.getByRole('button', { name: 'Pick another way' }).click();
  await expect(card(page).getByRole('button', { name: 'Download it' })).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Use it' })).toHaveCount(0);
});
