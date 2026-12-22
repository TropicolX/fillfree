import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { signInOn, startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { putSetting, settled, storedSetting } from './onboarding-steps';

/*
 * Onboarding's gallery (SPEC 4.1, "Built to the mockup" and "Success moments"): every screen at
 * the onboarding reference's 1440 by 900, in light and dark, and frames at 0, 150, 300 and 600 ms
 * of each success moment. It runs only when asked, with somewhere to put the pictures:
 *
 *   GALLERY_DIR=<folder> pnpm exec playwright test --project=chromium e2e/onboarding-gallery.spec.ts
 *
 * or with every other gallery, built first: `GALLERY_DIR=<folder> pnpm gallery`.
 *
 * A moment's frames hold the animations it starts at each time, leaving the screen's own as they
 * were. Where the moment counts up or fills fields at a pace, the page's clock is held at the
 * moment's start and moved on to each frame too; a ring that starts between frames runs on its own,
 * so the practice run's frames are close, not exact.
 */

const OUT = process.env['GALLERY_DIR'];
const FRAMES = [0, 150, 300, 600] as const;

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

// Its pictures hold the moments as they play, which the suite otherwise runs without.
test.use({
  grantedSites: OPENROUTER_SITES,
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'no-preference',
});
test.skip(OUT === undefined, 'Run with GALLERY_DIR set, to keep the pictures.');

/** What fillfree is unsure of on step 3, as the reference draws it: three things to check. */
const DOUBTS = [
  { field: 'contact.fullName', reason: 'Changed from all capitals' },
  {
    field: 'experience.experience-1.title',
    reason: 'Check which is the role and which the company',
  },
  { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
];

interface Moment {
  /** What sets it off. */
  start: () => Promise<void>;
  /** Waits until its screen is drawn. */
  drawn: () => Promise<void>;
  /** It counts up or fills at a pace, so the page's clock is held and moved on too. */
  timed?: boolean;
  /** It plays as its page loads, so every animation on the page is its own. */
  fresh?: boolean;
  /** Its frames' times, where it runs past the usual 600 ms. */
  times?: readonly number[];
  /** Its animations all start as it's drawn, so each frame sets them to the frame's time. */
  held?: boolean;
}

for (const theme of ['light', 'dark'] as const) {
  test(`onboarding's gallery, ${theme}`, async ({ page, extensionId, openRouter }) => {
    test.setTimeout(240_000);
    const dir = join(OUT ?? '', 'onboarding', theme);
    await mkdir(dir, { recursive: true });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      // Chrome’s built-in AI can't run here, so its card is the same in every run.
      Object.assign(globalThis, {
        LanguageModel: {
          availability: () => Promise.resolve('unavailable'),
          create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
        },
      });
      // No test can pin to the browser's own toolbar, so its answer is stood in for, and its word
      // of the change too, so the pin is noticed on a held clock.
      type Heard = (change: { isOnToolbar: boolean }) => void;
      const toolbar = { pinned: false, heard: new Set<Heard>() };
      Object.assign(globalThis, {
        pinNow: () => {
          toolbar.pinned = true;
          for (const hear of toolbar.heard) hear({ isOnToolbar: true });
        },
      });
      const { action } = (globalThis as unknown as { chrome: { action: Record<string, unknown> } })
        .chrome;
      action['getUserSettings'] = () => Promise.resolve({ isOnToolbar: toolbar.pinned });
      action['onUserSettingsChanged'] = {
        addListener: (hear: Heard) => toolbar.heard.add(hear),
        removeListener: (hear: Heard) => toolbar.heard.delete(hear),
      };
    });
    await page.clock.install();

    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const heading = () => page.getByRole('heading', { level: 1 });
    /**
     * The screen as it rests, whole. A full-page picture draws what's below the window with its
     * animations as they started, so a log that had risen in came out faint; with animations
     * finished first, it's drawn as it is.
     *
     * The practice run's screens are taller than the window, and its side panel runs the window's
     * height with what fillfree did last at its foot. A full-page picture in Chromium leaves that
     * line out (it's drawn as it was before it rose in, though a real resize doesn't touch it), so
     * those are the window, as the person first sees them: `whole` is false.
     */
    const shot = async (name: string, { whole = true } = {}) => {
      await settled(page);
      await page.screenshot({
        path: join(dir, `${name}.png`),
        fullPage: whole,
        animations: 'disabled',
      });
    };
    /** A moment's frames, at 0, 150, 300 and 600 ms. */
    const frames = async (
      name: string,
      { start, drawn, timed = false, held = true, fresh = false, times = FRAMES }: Moment,
    ) => {
      // What's already moving or done belongs to the screen, not the moment: only what the moment
      // starts is held at each frame's time, or a screen's finished entrance would play again.
      // A moment that plays as its page loads has the whole page to itself.
      const before = () =>
        page.evaluate((none) => {
          Object.assign(globalThis, {
            beforeMoment: new Set(none ? [] : document.getAnimations()),
          });
        }, fresh);
      if (!fresh) await before();
      // Held a second ahead of now: the clock may already have passed a nearer time by the time
      // it's asked, under load. Nothing of the moment has started yet, so no frame changes.
      if (timed) await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await start();
      await drawn();
      if (fresh) await before();
      let at = 0;
      for (const ms of times) {
        if (timed) await page.clock.runFor(ms - at);
        at = ms;
        if (held) {
          await page.evaluate((time) => {
            const before = (globalThis as unknown as { beforeMoment: Set<Animation> }).beforeMoment;
            for (const animation of document.getAnimations()) {
              if (before.has(animation)) continue;
              animation.pause();
              animation.currentTime = time;
            }
          }, ms);
        }
        // The window, as the person sees the moment: below it, a full-page picture would draw the
        // page's animations as they started.
        await page.screenshot({
          path: join(dir, `moment-${name}-${String(ms).padStart(3, '0')}.png`),
        });
      }
      if (held) {
        await page.evaluate(() => {
          const before = (globalThis as unknown as { beforeMoment: Set<Animation> }).beforeMoment;
          for (const animation of document.getAnimations()) {
            if (!before.has(animation)) animation.play();
          }
        });
      }
      if (timed) await page.clock.resume();
    };

    // 1. Welcome, as it plays in: the words rise, then the fields, then the middle one fills and
    // the check pops.
    await frames('welcome', {
      start: async () => {
        await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
      },
      drawn: () => expect(heading()).toBeFocused(),
      fresh: true,
      times: [0, 600, 1000, 1400, 2000],
    });
    await shot('01-welcome');

    // 2. The resume: dropped, read, and on to the AI step, whose bar says how it went.
    await button('start applying').click();
    await expect(heading()).toHaveText('drop your resume.');
    await shot('02-resume');
    const bytes = [...(await readFile('src/resume/fixtures/alex-rivera.pdf'))];
    const dropped = await page.evaluateHandle((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(data)], 'alex-rivera.pdf', { type: 'application/pdf' }),
      );
      return transfer;
    }, bytes);
    // As it's read: each box written in turn, then the words saying it's read as the last is
    // filled, on the page's clock, and its highlighter wiping off.
    await frames('resume-filling', {
      start: async () => {
        await page.dispatchEvent('main', 'dragenter', { dataTransfer: dropped });
        await page.dispatchEvent('main', 'drop', { dataTransfer: dropped });
      },
      drawn: () =>
        expect(
          page.getByRole('region', { name: 'Your resume file' }).locator('dd').first(),
        ).toHaveText('Alex Rivera'),
      timed: true,
      times: [0, 350, 850, 1350, 1750, 2500],
    });
    await expect(page.getByRole('main').getByRole('status')).toContainText('Read.');
    await shot('03-resume-read');
    await frames('resume-read', {
      start: () => button('Continue').click(),
      drawn: () =>
        expect(page.getByRole('region', { name: 'So far' }).getByRole('status')).toContainText(
          'Resume read',
        ),
      timed: true,
    });
    await shot('04-ai');

    // 3. Your AI: OpenRouter connected in place.
    const openRouterCard = page.getByRole('group', { name: 'Free AI with OpenRouter' });
    await frames('ai-connected', {
      start: () => signInOn(openRouterCard),
      drawn: () => expect(openRouterCard).toContainText('Connected using its free models'),
    });
    await shot('05-ai-connected');

    // 4. Check your profile, with three things to check, as the reference draws it.
    const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
    await putSetting(page, 'resumeImport', { ...summary, unsure: DOUBTS });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
    await page.reload();
    await expect(heading()).toHaveText('check these 3.');
    await shot('06-profile');
    await frames('field-fixed', {
      start: async () => {
        await button('Fix').first().click();
        await button('Done').click();
      },
      // By its name, which leaves out the old number fading: its text holds both until the turn
      // is over, and frames taken then showed the new number with the highlight not yet wiped.
      drawn: () =>
        expect(page.getByRole('heading', { level: 1, name: 'check these 2.' })).toBeVisible(),
    });
    await button('Looks right').click();

    // 5. Answer once.
    const question = (name: string) => page.getByRole('heading', { level: 2, name });
    await expect(question('Where can you already work?')).toBeVisible();
    await shot('07-answers');
    await page
      .getByRole('radiogroup', { name: 'United States' })
      .getByText('No sponsorship needed')
      .click();
    await button('Save').click();
    await expect(question('And everywhere else?')).toBeFocused();
    await frames('answer-saved', {
      start: () => page.keyboard.press('1'),
      drawn: () => expect(question('Would you move for a job?')).toBeFocused(),
    });
    for (const key of ['1', '3', '1', '4', '8', '2', '2', '2']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(50);
    }
    await expect(question('That’s all of them.')).toBeFocused();
    // At rest: the card just answered stays a moment, faded, on a timer that finishing the
    // animations doesn't move, and the card keeps its height until it goes.
    await expect(page.getByRole('main').locator('[inert]')).toHaveCount(0);
    await shot('08-answers-done');
    await button('Continue').click();

    // 6. Pin it.
    await expect(page.getByRole('list', { name: 'How to pin fillfree' })).toBeVisible();
    await shot('09-pin');
    await frames('pinned', {
      start: () =>
        page.evaluate(() => {
          (globalThis as unknown as { pinNow: () => void }).pinNow();
        }),
      // As its icon sets off, not as the title changes: by the time the title's change is seen,
      // the menu's room would have closed past winding back.
      drawn: () => expect(page.locator('[class*="_traveller_"]')).toBeAttached(),
      // Its icon travels from the menu for 600ms, then its ring and check as the menu's room
      // closes; at 920ms, on the page's clock, the step says it's pinned.
      timed: true,
      times: [0, 200, 400, 600, 760, 1000],
    });
    await expect(heading()).toHaveText('fillfree is pinned.');
    await shot('10-pinned');
    await button('Try it on a practice form').click();

    // 7. The practice run: the fields fill at their pace, then the why card.
    const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
    await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
    await shot('11-practice', { whole: false });
    await frames('practice-fill', {
      start: () => panel.getByRole('button', { name: 'Fill it' }).click(),
      drawn: () => expect(panel.getByRole('button', { name: 'Stop' })).toBeVisible(),
      timed: true,
      held: false,
    });
    const card = panel.getByRole('region', { name: 'One for you' });
    await expect(card.getByRole('button', { name: 'Growth' })).toBeVisible();
    await shot('12-practice-filled', { whole: false });
    await card.getByRole('button', { name: 'Growth' }).click();
    await card.getByRole('button', { name: 'A mission I believe in' }).click();
    // What the mission is about is the card's next step, asked after "Write it".
    await card.getByRole('button', { name: 'Write it' }).click();
    await card
      .getByRole('radiogroup', { name: 'Which mission?' })
      .getByRole('radio', { name: 'Small businesses' })
      .click();
    await shot('13-why-card', { whole: false });
    // A draft as a light model writes one for these taps, with its line for this job.
    openRouter.whyDraft =
      'I want my work to help small businesses, and I want room to grow as a designer.\n\nFor this job: I like that this team builds tools for independent shops.';
    // Written in a line at a time, then handed to its box.
    await frames('why-draft', {
      start: () => card.getByRole('button', { name: 'Write it' }).click(),
      drawn: () => expect(card.locator('[class*="_written_"]').first()).toBeAttached(),
      times: [0, 300, 700, 1100, 1500, 1900, 2300, 2700],
    });
    await expect(card.getByLabel('The answer')).toBeVisible();
    await shot('14-why-draft', { whole: false });
    await card.getByRole('button', { name: 'Use this' }).click();
    await expect(card.getByRole('status')).toContainText('fillfree will use this');

    // 8. Practice done, with its stamp; then "you're set".
    await frames('stamp', {
      start: () =>
        page.getByRole('form').getByRole('button', { name: 'Submit application' }).click(),
      drawn: () => expect(heading()).toHaveText(/^done in \d+ seconds?\.$/),
      timed: true,
    });
    await shot('15-practice-done');
    await frames('set', {
      start: () => button('Finish setup').click(),
      drawn: () => expect(heading()).toHaveText('you’re set, Alex.'),
      timed: true,
    });
    await shot('16-set');
  });
}
