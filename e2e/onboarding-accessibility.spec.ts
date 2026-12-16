import { readFile } from 'node:fs/promises';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { expectKeyboardWalk, SCHEMES, violations } from './accessibility';
import { test as base, expect } from './fixtures';
import { startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { MORE_ABOUT_YOU, putSetting, storedSetting } from './onboarding-steps';

/*
 * Onboarding against WCAG 2.2 A and AA (SPEC section 5: contrast in both themes, and a visible
 * focus state on every control): every screen and the states it rests in, from the welcome to
 * "you're set", in light and dark, through axe's rules and the keyboard's walk.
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

test.use({ grantedSites: OPENROUTER_SITES, viewport: { width: 1440, height: 900 } });

/** What fillfree is unsure of on "check your profile": three things to check. */
const DOUBTS = [
  { field: 'contact.fullName', reason: 'It was all in capitals' },
  {
    field: 'experience.experience-1.title',
    reason: 'Check which is the role and which the company',
  },
  { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
];

for (const colorScheme of SCHEMES) {
  test(`every onboarding screen passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    page,
    context,
    extensionId,
    openRouter,
  }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => {
      // Chrome’s built-in AI can't run here, so its card is the same in every run.
      Object.assign(globalThis, {
        LanguageModel: {
          availability: () => Promise.resolve('unavailable'),
          create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
        },
      });
      // No test can pin to the browser's own toolbar, so its answer is stood in for.
      const toolbar = { pinned: false };
      Object.assign(globalThis, {
        pinNow: () => {
          toolbar.pinned = true;
        },
      });
      const { action } = (globalThis as unknown as { chrome: { action: Record<string, unknown> } })
        .chrome;
      action['getUserSettings'] = () => Promise.resolve({ isOnToolbar: toolbar.pinned });
    });

    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const heading = () => page.getByRole('heading', { level: 1 });
    /** axe, then the keyboard's walk, on the screen as it rests. */
    const check = async (screen: string) => {
      const where = `${screen}, ${colorScheme}`;
      expect.soft(await violations(page), where).toEqual([]);
      await expectKeyboardWalk(page, where, 0);
    };

    // The welcome.
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
    await expect(heading()).toBeFocused();
    await check('the welcome');

    // The resume: before and once read.
    await button('start applying').click();
    await expect(heading()).toHaveText('drop your resume.');
    await check('the resume');
    const bytes = [...(await readFile('src/resume/fixtures/alex-rivera.pdf'))];
    const dropped = await page.evaluateHandle((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(data)], 'alex-rivera.pdf', { type: 'application/pdf' }),
      );
      return transfer;
    }, bytes);
    await page.dispatchEvent('main', 'dragenter', { dataTransfer: dropped });
    await page.dispatchEvent('main', 'drop', { dataTransfer: dropped });
    await expect(page.getByRole('main').getByRole('status')).toContainText('Read.');
    await check('the resume, read');

    // Your AI: its cards, then OpenRouter connected.
    await button('Continue').click();
    await expect(page.getByRole('region', { name: 'So far' }).getByRole('status')).toContainText(
      'Resume read',
    );
    await check('your AI');
    const openRouterCard = page.getByRole('group', { name: 'Free AI with OpenRouter' });
    const signingIn = context.waitForEvent('page');
    await openRouterCard.getByRole('button', { name: 'Connect OpenRouter' }).click();
    await (await signingIn).waitForEvent('close');
    await expect(openRouterCard).toContainText('Connected using its free models');
    await check('your AI, connected');

    // Check your profile, with three things to check, and one being fixed.
    const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
    await putSetting(page, 'resumeImport', { ...summary, unsure: DOUBTS });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
    await page.reload();
    await expect(heading()).toHaveText('check these 3.');
    await check('your profile');
    await button('Fix').first().click();
    await expect(button('Done')).toBeVisible();
    await check('your profile, a field being fixed');
    await button('Done').click();
    await expect(page.getByRole('heading', { level: 1, name: 'check these 2.' })).toBeVisible();
    await button('Looks right').click();

    // Answer once: the first question, then all of them answered. The ones between are answered
    // by keys pressed on the question that has the keyboard, which a walk would move. Each waits
    // for its question: a key pressed while the answer before is still saving is ignored.
    const question = (name: string) => page.getByRole('heading', { level: 2, name });
    await expect(question('Where can you already work?')).toBeVisible();
    await check('answer once');
    await page
      .getByRole('radiogroup', { name: 'United States' })
      .getByText('No sponsorship needed')
      .click();
    await button('Save').click();
    for (const [asked, key] of [
      ['And everywhere else?', '1'],
      ['Would you move for a job?', '1'],
      ['When could you start?', '3'],
      ['What salary are you after?', '1'],
      ['How do you describe your gender?', '4'],
      ['Which of these describe you?', '8'],
      ['Do you have a disability?', '2'],
      ['Are you a veteran?', '2'],
      [MORE_ABOUT_YOU, '2'],
    ] as const) {
      await expect(question(asked)).toBeFocused();
      await page.keyboard.press(key);
    }
    await expect(question('That’s all of them.')).toBeFocused();
    await expect(page.getByRole('main').locator('[inert]')).toHaveCount(0);
    await check('answer once, all answered');
    await button('Continue').click();

    // Pin it: before and after.
    await expect(page.getByRole('list', { name: 'How to pin fillfree' })).toBeVisible();
    await check('pin it');
    await page.evaluate(() => {
      (globalThis as unknown as { pinNow: () => void }).pinNow();
    });
    await expect(heading()).toHaveText('fillfree is pinned.');
    await check('pin it, pinned');
    await button('Try it on a practice form').click();

    // The practice run: before "Fill it", filled with its card, the card's next step and its
    // draft.
    const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
    await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
    await check('the practice run');
    await panel.getByRole('button', { name: 'Fill it' }).click();
    const card = panel.getByRole('region', { name: 'One for you' });
    await expect(card.getByRole('button', { name: 'Growth' })).toBeVisible();
    await check('the practice run, filled');
    await card.getByRole('button', { name: 'Growth' }).click();
    await card.getByRole('button', { name: 'A mission I believe in' }).click();
    await card.getByRole('button', { name: 'Write it' }).click();
    await card
      .getByRole('radiogroup', { name: 'Which mission?' })
      .getByRole('radio', { name: 'Small businesses' })
      .click();
    await check('the practice run, its card’s next step');
    openRouter.whyDraft =
      'I want my work to help small businesses, and I want room to grow as a designer.\n\nFor this job: I like that this team builds tools for independent shops.';
    await card.getByRole('button', { name: 'Write it' }).click();
    await expect(card.getByLabel('The answer')).toBeVisible();
    await check('the practice run, its card’s draft');
    await card.getByRole('button', { name: 'Use this' }).click();
    await expect(card.getByRole('status')).toContainText('fillfree will use this');

    // Practice done, then "you're set".
    await page.getByRole('form').getByRole('button', { name: 'Submit application' }).click();
    await expect(heading()).toHaveText(/^done in \d+ seconds?\.$/u);
    await check('the practice run, done');
    await button('Finish setup').click();
    await expect(heading()).toHaveText('you’re set, Alex.');
    await check('you’re set');
  });
}
