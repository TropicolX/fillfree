import type { Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { PRACTICE_POSTING } from '../src/app/onboarding/practice';
import { test as base, expect } from './fixtures';
import { signInOn, startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { bankShelf, giveResume } from './onboarding-steps';

/*
 * The practice run's why card with the person's AI connected (SPEC 4.1, step 7: "the draft
 * appears"): their AI writes the draft from their taps and line, and the card says so. Against a
 * stand-in for openrouter.ai; the build grants its sites, as the person's "Allow" would.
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

/**
 * Alex Rivera's resume read, OpenRouter connected, and the practice run filled to its why card.
 * Chrome’s built-in AI can't run during the AI step, so its card is the same in every run. With
 * `onDevice` it's ready from the practice run on, and answers every prompt with those words. One
 * stand-in does both: Playwright doesn't say in which order two would run.
 */
async function atTheCardWithAi(page: Page, extensionId: string, onDevice?: string) {
  await page.addInitScript(() => {
    const answer = () => sessionStorage.getItem('on-device-answer');
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve(answer() === null ? 'unavailable' : 'available'),
        create: () => {
          const words = answer();
          return words === null
            ? Promise.reject(new DOMException('Not in this test', 'NotSupportedError'))
            : Promise.resolve({ prompt: () => Promise.resolve(words), destroy: () => undefined });
        },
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

  if (onDevice !== undefined) {
    await page.evaluate((words) => {
      sessionStorage.setItem('on-device-answer', words);
    }, onDevice);
  }
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  return panel.getByRole('region', { name: 'One for you' });
}

test('with an AI connected, it writes the why card’s draft from the taps, and says so', async ({
  page,
  extensionId,
  openRouter,
}) => {
  const card = await atTheCardWithAi(page, extensionId);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'A strong team' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByLabel('The answer')).toHaveValue('Room to grow, alongside a strong team.');
  await expect(
    card.getByText('Your AI wrote this from your taps. Change anything before you use it.'),
  ).toBeVisible();
  // One request.
  expect(openRouter.seen.whyRequests).toHaveLength(1);
  // What they picked, their work from the profile, and the job with its posting as page text:
  // nothing else of theirs.
  const asked = openRouter.seen.whyRequests[0]?.[1]?.content ?? '';
  expect(asked).toContain(`<page_content source="job posting">\n${PRACTICE_POSTING}\n`);
  expect(asked).toMatch(
    /They picked: room to grow; a strong team\.\nThey wrote nothing of their own\.\nTheir work history: Senior Product Designer at Parcel, 2021 to now.*\nThe job they're applying for: Senior Product Designer at Practice Studio\. Its posting is below\.\nWrite the answer\.$/s,
  );
});

test('the line tying a want to this job goes on this form, and only what they want is kept', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.whyDraft =
    'I want room to grow, on a strong team.\n\nFor this job: I like that leads rotate here, so I’d get to run a project.';
  const card = await atTheCardWithAi(page, extensionId);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  const whole =
    'I want room to grow, on a strong team. I like that leads rotate here, so I’d get to run a project.';
  await expect(card.getByLabel('The answer')).toHaveValue(whole);
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'Saved. fillfree will use this when a form asks what you want.',
  );
  await expect(
    page.getByRole('form').getByLabel('What are you looking for in your next role?'),
  ).toHaveValue(whole);
  // What's kept for other forms is what they want, without this job's line.
  expect(await bankShelf(page, 'why')).toEqual([
    expect.objectContaining({ words: 'I want room to grow, on a strong team.' }),
  ]);
});

test('with only this job’s line left, it’s in the form, nothing is kept, and focus moves on', async ({
  page,
  extensionId,
  openRouter,
}) => {
  openRouter.whyDraft = 'I want room to grow.\n\nFor this job: I like that leads rotate here.';
  const card = await atTheCardWithAi(page, extensionId);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  const answer = card.getByLabel('The answer');
  await expect(answer).toHaveValue('I want room to grow. I like that leads rotate here.');
  // Their part taken out, the job's line left as the AI wrote it.
  await answer.fill('I like that leads rotate here.');
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'It’s in the form. It’s about this job alone, so nothing is kept for next time.',
  );
  // On to what's left for them, as after any answer.
  await expect(
    page
      .getByRole('form')
      .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?'),
  ).toBeFocused();
  expect(await bankShelf(page, 'why')).toEqual([]);
});

test('what fillfree asked their AI for is listed in settings’ “Usage” afterwards', async ({
  page,
  extensionId,
  openRouter,
}) => {
  const card = await atTheCardWithAi(page, extensionId);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByLabel('The answer')).toHaveValue('Room to grow, alongside a strong team.');

  // The log is written as each request is made, in the database the dashboard reads.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const usage = page.getByRole('region', { name: 'Usage' });
  const latest = usage.getByRole('list', { name: 'Latest requests' }).getByRole('listitem');
  const when = String.raw`\d{1,2}:\d{2}\s?[AP]M\s*`;
  const which = String.raw`\s*Free AI with OpenRouter\u00a0· Answered`;
  // Newest first: the draft just written, and before it the resume's gaps, filled as the AI
  // connected.
  await expect(latest).toHaveText([
    new RegExp(`^${when}Wrote what you’re looking for next${which}$`),
    new RegExp(`^${when}Filled in what your resume left unclear${which}$`),
  ]);
  await expect(
    usage.getByRole('list', { name: 'Requests to each AI' }).getByRole('listitem'),
  ).toHaveText([/^Free AI with OpenRouter\s*2 requests$/]);
  // One line for each thing the stand-in was asked to do, and no more.
  expect(openRouter.seen.whyRequests).toHaveLength(1);
  expect(openRouter.seen.fillRequests).toHaveLength(1);
});

test('with Chrome’s built-in AI ready on this computer, it writes the draft, and OpenRouter is asked nothing', async ({
  page,
  extensionId,
  openRouter,
}) => {
  const card = await atTheCardWithAi(page, extensionId, 'Growth, with a strong team around me.');
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'A strong team' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();

  await expect(card.getByLabel('The answer')).toHaveValue('Growth, with a strong team around me.');
  expect(openRouter.seen.whyRequests).toHaveLength(0);
  // Settings' "Usage" names it, as it was never one of their connections.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await expect(
    page
      .getByRole('region', { name: 'Usage' })
      .getByRole('list', { name: 'Requests to each AI' })
      .getByRole('listitem'),
  ).toHaveText([/^Free AI with OpenRouter\s*1 request$/, /^Chrome’s built-in AI\s*1 request$/]);
});
