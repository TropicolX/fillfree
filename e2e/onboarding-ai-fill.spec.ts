import type { Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { giveResume, storedSetting } from './onboarding-steps';
import { readStore } from './storage';

/*
 * The model's fill in onboarding (SPEC 4.1, step 3): once an AI connects, fillfree has it read the
 * resume for what code missed, says so under the cards, and puts what it fills into the profile,
 * marked for the person to check. Against a stand-in for openrouter.ai; the build grants its
 * sites, as the person's "Allow" would.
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

/** The line under the cards, and its live region, both saying `words`. */
async function says(page: Page, words: string) {
  await expect(page.locator('p:not([role="status"])', { hasText: words })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: words })).toHaveCount(1);
}

/** Alex Rivera's resume read, then the AI step, with OpenRouter connected there. */
async function connectAfterResume(page: Page, extensionId: string) {
  // Chrome's built-in AI can't run here, so its card is the same in every run.
  await page.addInitScript(() => {
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve('unavailable'),
        create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
      },
    });
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const card = page.getByRole('group', { name: 'Free AI with OpenRouter' });
  await card.getByRole('button', { name: 'Connect OpenRouter' }).click();
  await expect(card).toContainText('Connected using its free models');
}

test('once an AI connects, it fills in what code missed, says so, and marks it to check', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.fills.push(
    {
      field: 'headline',
      value: 'Senior Product Designer',
      quote: 'Senior Product Designer, Parcel',
    },
    // Made up: it isn't in the resume, so fillfree drops it.
    { field: 'summary', value: 'Loves checkouts.', quote: 'Loves checkouts.' },
  );

  await connectAfterResume(page, extensionId);

  await says(page, "your AI filled in 1 part of your profile. you'll check it in step 3.");
  // The resume went once, as marked data.
  expect(openRouter.seen.fillRequests).toHaveLength(1);
  const asked = openRouter.seen.fillRequests[0]?.find(({ role }) => role === 'user')?.content;
  expect(asked).toContain('<page_content source="the resume the person gave fillfree">');
  expect(asked).toContain('alex.rivera@example.com');
  const summary = (await storedSetting(page, 'resumeImport')) as {
    profileId: string;
    unsure: unknown[];
    aiFilledAt?: number;
  };
  expect(summary.unsure).toEqual([{ field: 'headline', reason: 'Your AI filled this in' }]);
  expect(summary.aiFilledAt).toEqual(expect.any(Number));
  expect(await readStore(page, 'fillfree', 'profiles', summary.profileId)).toMatchObject({
    headline: 'Senior Product Designer',
    summary: '',
  });

  // Once for each resume: opening onboarding again asks nothing more.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.waitForLoadState('networkidle');
  expect(openRouter.seen.fillRequests).toHaveLength(1);
  await expect(page.getByText('your AI filled in')).toHaveCount(0);
});

test("says when the AI couldn't read the resume, quietly, and leaves it to try again", async ({
  page,
  extensionId,
  openRouter,
}) => {
  // An answer in the wrong shape.
  openRouter.fills.push({ field: 'headline' } as never);

  await connectAfterResume(page, extensionId);

  await says(page, "your AI couldn't read your resume this time. fillfree will try again later.");
  expect(await storedSetting(page, 'resumeImport')).not.toHaveProperty('aiFilledAt');
});
