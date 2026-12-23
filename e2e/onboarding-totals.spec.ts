import type { Page, Worker } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { countsToday as today, readStore } from './storage';

/*
 * Setup in the day's totals (SPEC 2.9): each step reached and finished, how the resume went and
 * the kind of AI connected, each counted once however often it happens, and nothing on a visit.
 */

/** Chrome’s built-in AI, ready on this computer, so the AI step can connect it. */
const chromeAiReady = (page: Page) =>
  page.addInitScript(() => {
    const session = {
      prompt: () => Promise.resolve('ready'),
      promptStreaming: () =>
        new ReadableStream<string>({
          start(controller) {
            controller.enqueue('ready');
            controller.close();
          },
        }),
      destroy: () => undefined,
    };
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve('available'),
        create: () => Promise.resolve(session),
      },
    });
  });

/**
 * Holds the day's totals from the background for `ms`, as another of fillfree's pages writing to
 * them does: a count made meanwhile is written only once the hold ends. Resolves once it's begun.
 */
async function holdTotals(serviceWorker: Worker, ms: number): Promise<void> {
  await serviceWorker.evaluate(
    (ms) =>
      new Promise<void>((resolve) => {
        const opening = indexedDB.open('fillfree');
        opening.onsuccess = () => {
          const db = opening.result;
          const totals = db.transaction('totals', 'readwrite').objectStore('totals');
          const scope = globalThis as unknown as { holding?: boolean };
          const until = Date.now() + ms;
          scope.holding = true;
          const again = () => {
            if (Date.now() < until) totals.count().onsuccess = again;
            else scope.holding = false;
          };
          again();
          db.close();
          resolve();
        };
      }),
    ms,
  );
}

/** Setup from its welcome, once the welcome's count is written. */
async function atWelcome(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  await expect.poll(() => today(page)).toEqual({ 'setup reached: welcome': 1 });
}

/** On to the resume step, then "Skip setup" at once, to the dashboard. */
async function skipFromResume(page: Page, extensionId: string) {
  await page.getByRole('button', { name: 'start applying', exact: true }).click();
  await expect(page).toHaveURL(/#\/resume$/);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
}

/** From the welcome to the resume step, once it's on screen. */
async function start(page: Page, onboarding: string) {
  await page.goto(`${onboarding}#/welcome`);
  await page.getByRole('button', { name: 'start applying', exact: true }).click();
  // The welcome has a file input of its own, for a backup: the resume step's is wanted.
  await expect(page).toHaveURL(/#\/resume$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

test('setup counts each step reached and finished once, the resume read and the AI connected, and a visit nothing', async ({
  page,
  extensionId,
}) => {
  await chromeAiReady(page);
  const onboarding = `chrome-extension://${extensionId}/onboarding.html`;
  await start(page, onboarding);
  await giveResume(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  // Back to the resume and on again: each step is counted once.
  await page.goBack();
  await expect(page).toHaveURL(/#\/resume$/);
  await page.goForward();
  await page.getByRole('button', { name: 'Other ways to connect' }).click();
  await page
    .getByRole('group', { name: 'Chrome’s built-in AI' })
    .getByRole('button', { name: 'Use it' })
    .click();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeFocused();

  const setup = {
    'setup reached: welcome': 1,
    'setup reached: resume': 1,
    'resume read': 1,
    'setup finished: resume': 1,
    'setup reached: ai': 1,
    'AI connected: chrome-ai': 1,
    'setup finished: ai': 1,
  };
  await expect.poll(() => today(page)).toEqual(setup);

  // A visit from settings counts nothing, even to a step setup hasn't reached. A count lands
  // within moments of the step showing, so a second later there's none.
  await page.goto(`${onboarding}?from=settings#/answers`);
  await expect(page.getByRole('button', { name: 'Back to settings' }).first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await today(page)).toEqual(setup);
});

test('setup counts a resume it couldn’t read and the step skipped, and an AI connected on a visit nothing', async ({
  page,
  extensionId,
}) => {
  await chromeAiReady(page);
  const onboarding = `chrome-extension://${extensionId}/onboarding.html`;
  await start(page, onboarding);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 and nothing else'),
    });
  await expect(page.getByText('Code E403 · Report it')).toBeVisible();
  await page.getByRole('button', { name: 'Go on without a resume' }).click();
  await expect(page).toHaveURL(/#\/ai$/);

  const setup = {
    'setup reached: welcome': 1,
    'setup reached: resume': 1,
    'resume not read': 1,
    // Its code, shown under what went wrong, and with no site.
    'error E403': 1,
    'resume skipped': 1,
    'setup reached: ai': 1,
  };
  await expect.poll(() => today(page)).toEqual(setup);

  // The AI step wasn't finished in setup. Finished on a visit from settings, it isn't counted, nor
  // the AI connected: the step is kept as finished, and a second later there's still no count.
  await page.goto(`${onboarding}?from=settings#/ai`);
  await page.getByRole('button', { name: 'Other ways to connect' }).click();
  await page
    .getByRole('group', { name: 'Chrome’s built-in AI' })
    .getByRole('button', { name: 'Use it' })
    .click();
  await expect
    .poll(() => readStore(page, 'fillfree', 'settings', 'onboardingDone'))
    .toEqual({ key: 'onboardingDone', value: ['ai'] });
  await page.waitForTimeout(1000);
  expect(await today(page)).toEqual(setup);
});

test('a fill of the practice form counts nothing', async ({ page, extensionId }) => {
  const onboarding = `chrome-extension://${extensionId}/onboarding.html`;
  await page.goto(`${onboarding}#/resume`);
  await giveResume(page);
  await page.goto(`${onboarding}#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(panel.getByRole('status').first()).toHaveText(/^Filled /);

  // Setup's own counts land within moments; a second later there's still no fill among them.
  await expect.poll(() => today(page)).toHaveProperty(['setup reached: practice'], 1);
  await page.waitForTimeout(1000);
  expect(Object.keys(await today(page)).filter((name) => /^(fills|fields) /u.test(name))).toEqual(
    [],
  );
});

test('a step’s count being written as setup is left for the dashboard is kept', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await atWelcome(page, extensionId);
  // The resume step's count waits for the hold, and "Skip setup" is pressed before it ends.
  await holdTotals(serviceWorker, 700);
  await skipFromResume(page, extensionId);
  await expect
    .poll(() => today(page))
    .toMatchObject({ 'setup reached: welcome': 1, 'setup reached: resume': 1 });
});

test('a step finished as setup is left for the dashboard is kept, and its count', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/set`);
  await expect.poll(() => today(page)).toEqual({ 'setup reached: set': 1 });
  await holdTotals(serviceWorker, 700);
  await page.getByRole('button', { name: 'open the dashboard' }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
  await expect
    .poll(() => readStore(page, 'fillfree', 'settings', 'onboardingDone'))
    .toEqual({ key: 'onboardingDone', value: ['set'] });
  await expect.poll(() => today(page)).toMatchObject({ 'setup finished: set': 1 });
});

test('leaving setup waits a second at most for its writes, so one that never ends doesn’t hold the person there', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await atWelcome(page, extensionId);
  await holdTotals(serviceWorker, 6000);
  await skipFromResume(page, extensionId);
  // The dashboard opened while the count was still held.
  expect(
    await serviceWorker.evaluate(() => (globalThis as unknown as { holding?: boolean }).holding),
  ).toBe(true);
});
