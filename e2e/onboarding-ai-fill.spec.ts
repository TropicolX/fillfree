import type { Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { signInOn, startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import {
  dropFile,
  dropResume,
  giveResume,
  holdReads,
  ownPaper,
  releaseReads,
  storedSetting,
} from './onboarding-steps';
import { readStore } from './storage';

/*
 * The model's fill in onboarding (SPEC 4.1, step 3): once an AI connects, fillfree has it read the
 * resume for what code missed, says what came of it, and puts what it fills into the profile, on
 * their paper in the colour of what they've yet to read and marked for them to check. Against a stand-in for openrouter.ai; the build grants its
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

/** The step's line on it, seen and heard, and said the once. */
async function says(page: Page, words: string) {
  await expect(page.getByRole('status').filter({ hasText: words })).toBeVisible();
  await expect(page.getByText(words)).toHaveCount(1);
}

/** Alex Rivera's resume read, then the AI step, with OpenRouter connected there. */
async function connectAfterResume(page: Page, extensionId: string) {
  // Chrome’s built-in AI can't run here, so its card is the same in every run.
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
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'pick your AI.' })).toBeFocused();
  await signInOn(page.getByRole('group', { name: 'Not paying?' }));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your AI is connected.');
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

  await says(page, 'Your AI added a line to your resume. You’ll check it in step 3.');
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
  await expect(page.getByText('Your AI added')).toHaveCount(0);
});

test("says when the AI couldn't read the resume, quietly, and leaves it to try again", async ({
  page,
  extensionId,
  openRouter,
}) => {
  // An answer in the wrong shape.
  openRouter.fills.push({ field: 'headline' } as never);

  await connectAfterResume(page, extensionId);

  await says(page, 'Your resume’s fine. Your AI couldn’t read it this time.');
  expect(await storedSetting(page, 'resumeImport')).not.toHaveProperty('aiFilledAt');
});

test('it reads the resume they have, where the file given over it can’t be read', async ({
  page,
  extensionId,
  openRouter,
}) => {
  await connectAfterResume(page, extensionId);
  await expect.poll(() => openRouter.seen.fillRequests.length).toBe(1);
  // Kept, and not only asked for: left before then, it's asked for again on the next page.
  await expect
    .poll(() => storedSetting(page, 'resumeImport'))
    .toHaveProperty('aiFilledAt', expect.any(Number));
  await holdReads(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await page.reload();
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('2 roles, 1 degree, 4 skills.');

  // One that won't open, then one too big to read: each time the good one is still being read.
  for (const [nth, { bytes, said }] of [
    { bytes: Buffer.from('%PDF-1.7 and nothing else'), said: 'that one won’t open.' },
    { bytes: Buffer.alloc(21_000_000), said: 'that one’s too big.' },
  ].entries()) {
    openRouter.fills.push({
      field: 'headline',
      value: 'Senior Product Designer',
      quote: 'Senior Product Designer, Parcel',
    });
    await dropResume(page);
    await expect(page.getByText('Reading alex-rivera.pdf on this device')).toBeVisible();
    await dropFile(page, { name: 'over.pdf', type: 'application/pdf', bytes });
    await releaseReads(page);
    await expect(heading).toHaveText(said);
    await expect.poll(() => openRouter.seen.fillRequests.length).toBe(nth + 2);
    await expect(ownPaper(page).locator('mark')).toHaveText('Senior Product Designer');
    await page.reload();
    await expect(heading).toHaveText('2 roles, 1 degree, 4 skills.');
  }
});
