import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';

/*
 * A title's word on the highlighter keeps the highlighter's room from its first frame, so the
 * highlighter sweeps in as the word first shows.
 */

// Its tests are of the motion itself, which the rest run without (playwright.config.ts).
test.use({ reducedMotion: 'no-preference' });

/** When the title's highlighter starts to sweep, and when its word first shows, as CSS times. */
function sweepAndWord(page: Page): Promise<{ sweep: string; shows: string }> {
  return page
    .getByRole('heading', { level: 1 })
    .locator('[data-sweep]')
    .evaluate((highlight) => {
      // The word shows as the nearest moment around it starts to bring it in, or at once if none.
      let shows = '0s';
      for (let at = highlight.parentElement; at !== null; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.animationName !== 'none') {
          shows = style.animationDelay;
          break;
        }
      }
      return { sweep: getComputedStyle(highlight, '::before').animationDelay, shows };
    });
}

test('the welcome’s highlighter sweeps in as its line rises', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await sweepAndWord(page)).toEqual({ sweep: '0.1s', shows: '0.1s' });
});

test('each step’s title sweeps its highlighter in as the title shows', async ({
  page,
  extensionId,
}) => {
  const open = async (route: string) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  };
  await open('resume');
  expect(await sweepAndWord(page)).toEqual({ sweep: '0s', shows: '0s' });
  await giveResume(page);
  for (const route of ['ai', 'profile', 'answers', 'practice', 'set']) {
    await open(route);
    expect(await sweepAndWord(page), route).toEqual({ sweep: '0s', shows: '0s' });
  }
});

test('practice done’s highlighter sweeps in with its headline', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await panel
    .getByRole('region', { name: 'One for you' })
    .getByRole('button', { name: 'I’ll type it myself' })
    .click();
  await form
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
  expect(await sweepAndWord(page)).toEqual({ sweep: '0s', shows: '0s' });
});
