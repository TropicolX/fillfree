import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { readStore } from './storage';

/*
 * Setup in the day's totals (SPEC 2.9): each step reached and finished, how the resume went and
 * the kind of AI connected, each counted once however often it happens, and nothing on a visit.
 */

/** Today's totals, as fillfree's database holds them: a row a day, and this is the first. */
async function today(page: Page): Promise<Record<string, number>> {
  const days = (await readStore(page, 'fillfree', 'totals')) as string[] | undefined;
  const [day] = days ?? [];
  if (day === undefined) return {};
  const row = (await readStore(page, 'fillfree', 'totals', day)) as {
    counts: Record<string, number>;
  };
  return row.counts;
}

/** Chrome's built-in AI, ready on this computer, so the AI step can connect it. */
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
  await page
    .getByRole('group', { name: "Chrome's built-in AI" })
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
    .setInputFiles({ name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from('Alex') });
  await expect(page.getByRole('button', { name: 'Choose a different file' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page).toHaveURL(/#\/ai$/);

  const setup = {
    'setup reached: welcome': 1,
    'setup reached: resume': 1,
    'resume not read': 1,
    'resume skipped': 1,
    'setup reached: ai': 1,
  };
  await expect.poll(() => today(page)).toEqual(setup);

  // The AI step wasn't finished in setup. Finished on a visit from settings, it isn't counted, nor
  // the AI connected: the step is kept as finished, and a second later there's still no count.
  await page.goto(`${onboarding}?from=settings#/ai`);
  await page
    .getByRole('group', { name: "Chrome's built-in AI" })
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
