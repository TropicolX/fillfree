import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { API, IN_OSLO, keepAnswer, setUp } from './agent-setup';
import { queued, rowsOf, startApplying, test } from './queue-steps';
import { answerBoards, siteSaw } from './sites';
import { putRecord, readStore } from './storage';

/*
 * SPEC 2.4: "When an employer says not to use AI, fillfree warns plainly and lets the person
 * decide, and the choice is remembered for that company." A queued application whose posting asks
 * for no AI stops before its model is asked, its row saying why; where they've chosen their AI at
 * the company, it runs as any other. The board is a stand-in: nothing reaches the real one.
 */

const RULE = 'Please do not use AI tools to write your answers.';

/** A made-up posting that asks for no AI, as Greenhouse's board gives one: its marks escaped. */
const POSTING = [
  '<p>We keep 12 islands connected all year, in any weather.</p>',
  '<h3>How to apply</h3>',
  `<p>${RULE}</p>`,
]
  .join('')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

/** A job as the feed keeps one from Practice Studio's own Greenhouse board. */
const JOB = {
  id: 'job-4101',
  createdAt: 1_000,
  updatedAt: 1_000,
  source: 'greenhouse',
  sourceId: 'practice-studio/4101',
  title: 'Harbour Pilot 1',
  company: 'Practice Studio',
  place: 'Oslo, Norway',
  listing: 'https://job-boards.greenhouse.io/practice-studio/jobs/4101',
  application: { state: 'unknown' },
  alsoOn: [],
};

/** Lines the job up from the Applications page, with their choices kept first, and starts it. */
async function startTheJob(
  page: Page,
  extensionId: string,
  chosen: Record<string, string>,
  { fromFeed = true } = {},
) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'settings', { key: 'noAiChoices', value: chosen });
  // From the feed, its job names the company; lined up from a page, nothing does but its posting.
  if (fromFeed) await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(
    page,
    'fillfree',
    'queue',
    fromFeed ? { ...queued(1), jobId: JOB.id } : queued(1),
  );
  // Written past Dexie, which a page's live reads don't hear of: the page is read afresh.
  await page.reload();
  await startApplying(page);
  await stopped(page);
}

/** Waits till the queue has nothing waiting or running: each application paused or over. */
async function stopped(page: Page) {
  await expect
    .poll(
      async () =>
        (await rowsOf(page)).filter(({ state }) => state === 'waiting' || state === 'running')
          .length,
      { timeout: 90_000, intervals: [500] },
    )
    .toBe(0);
}

/** How each row stands, as "state why". */
const standing = async (page: Page) =>
  (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`);

/** What the person chose where employers ask for no AI, kept by company. */
const choicesKept = async (page: Page) =>
  (
    (await readStore(page, 'fillfree', 'settings', 'noAiChoices')) as
      { value?: unknown } | undefined
  )?.value;

/** The job's tab, as the queue opened it. */
const tabOf = (page: Page) =>
  page
    .context()
    .pages()
    .find((each) => each.url().includes('/practice-studio/jobs/4101'));

test('a queued application whose posting asks for no AI stops before its model is asked, saying why', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(120_000);
  await setUp(page, extensionId);
  await answerBoards(context, { [`${API}/4101`]: { ...IN_OSLO, content: POSTING } });
  // The model's turn, were it asked: the submit.
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });

  await startTheJob(page, extensionId, {});

  expect((await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`)).toEqual([
    'paused asks-no-ai',
  ]);
  await expect(page.getByRole('region', { name: /^Needs you/ })).toContainText(
    `Practice Studio asks you not to use AI, so fillfree stopped before asking yours. “${RULE}”`,
  );
  expect(openRouter.seen.agentRequests).toEqual([]);
  const tab = tabOf(page);
  expect(tab === undefined ? undefined : (await siteSaw(tab)).submissions).toBe(0);
});

test('where they chose their AI at the company, its queued application runs on', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(120_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  await answerBoards(context, { [`${API}/4101`]: { ...IN_OSLO, content: POSTING } });
  // The model's one turn: the submit, which "review before submit" leaves to the person.
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });

  // Chosen at another of Practice Studio's applications, kept by the company's key.
  await startTheJob(page, extensionId, { 'practice studio': 'their-ai' });

  expect((await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`)).toEqual([
    'paused ready-to-submit',
  ]);
  expect(openRouter.seen.agentRequests).toHaveLength(1);
  const tab = tabOf(page);
  expect(tab === undefined ? undefined : (await siteSaw(tab)).submissions).toBe(0);
});

test('their AI, chosen on the row, carries the application on with it and is kept for the company', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  await answerBoards(context, { [`${API}/4101`]: { ...IN_OSLO, content: POSTING } });
  // The model's one turn, once it's asked: the submit, which "review before submit" leaves.
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });
  await startTheJob(page, extensionId, {});
  expect(await standing(page)).toEqual(['paused asks-no-ai']);
  await expect(
    page
      .getByRole('region', { name: /^Needs you/ })
      .getByText('fillfree remembers this for Practice Studio.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Use my AI anyway: Harbour Pilot 1' }).click();

  await expect
    .poll(() => standing(page), { timeout: 90_000, intervals: [500] })
    .toEqual(['paused ready-to-submit']);
  expect(openRouter.seen.agentRequests).toHaveLength(1);
  expect(await choicesKept(page)).toEqual({ 'practice studio': 'their-ai' });
  const tab = tabOf(page);
  expect(tab === undefined ? undefined : (await siteSaw(tab)).submissions).toBe(0);
});

test('their own answers, chosen on the row, leave the application theirs to finish, kept for the company', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await answerBoards(context, { [`${API}/4101`]: { ...IN_OSLO, content: POSTING } });
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });
  await startTheJob(page, extensionId, {});

  await page.getByRole('button', { name: 'Write my own answers: Harbour Pilot 1' }).click();

  await expect(page.getByRole('region', { name: /^Needs you/ })).toContainText(
    'You chose to write your own answers for Practice Studio. Finish them in its tab, then submit it yourself.',
  );
  await expect(page.getByRole('button', { name: 'I sent it: Harbour Pilot 1' })).toBeVisible();
  await stopped(page);
  expect(await standing(page)).toEqual(['paused own-answers']);
  expect(openRouter.seen.agentRequests).toEqual([]);
  expect(await choicesKept(page)).toEqual({ 'practice studio': 'myself' });
});

test('their AI, chosen on the row of a job whose company isn’t known, carries that one application on', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  await answerBoards(context, { [`${API}/4101`]: { ...IN_OSLO, content: POSTING } });
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });
  await startTheJob(page, extensionId, {}, { fromFeed: false });
  const needsYou = page.getByRole('region', { name: /^Needs you/ });
  await expect(needsYou).toContainText('This employer asks you not to use AI');
  await expect(needsYou.getByText(/fillfree remembers/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Use my AI anyway: Harbour Pilot 1' }).click();

  await expect
    .poll(() => standing(page), { timeout: 90_000, intervals: [500] })
    .toEqual(['paused ready-to-submit']);
  expect(openRouter.seen.agentRequests).toHaveLength(1);
  // Kept for that application alone: there's no company to keep it by.
  expect(await choicesKept(page)).toEqual({});
});

test('at a company where they chose to write their own, a queued application is theirs to finish, asking nothing again', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(120_000);
  await setUp(page, extensionId);
  await answerBoards(context, { [`${API}/4101`]: { ...IN_OSLO, content: POSTING } });
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });

  // Chosen at another of Practice Studio's applications, kept by the company's key.
  await startTheJob(page, extensionId, { 'practice studio': 'myself' });

  expect(await standing(page)).toEqual(['paused own-answers']);
  const needsYou = page.getByRole('region', { name: /^Needs you/ });
  await expect(needsYou).toContainText(
    'You chose to write your own answers for Practice Studio. Finish them in its tab, then submit it yourself.',
  );
  await expect(page.getByRole('button', { name: 'I sent it: Harbour Pilot 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use my AI anyway: Harbour Pilot 1' })).toHaveCount(
    0,
  );
  expect(openRouter.seen.agentRequests).toEqual([]);
});

test('SPEC 2.4 in a queue: the application pauses while the others go on, and the company’s next follows the choice', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  // Two of Practice Studio's postings ask for no AI; the third job's posting doesn't.
  await answerBoards(context, {
    [`${API}/4101`]: { ...IN_OSLO, content: POSTING },
    [`${API}/4102`]: { ...IN_OSLO, content: POSTING },
    [`${API}/4103`]: IN_OSLO,
  });
  // The one turn a model is asked for: the third job's submit, left to the person.
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const second = {
    ...JOB,
    id: 'job-4102',
    sourceId: 'practice-studio/4102',
    title: 'Harbour Pilot 2',
  };
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'jobs', second);
  await putRecord(page, 'fillfree', 'queue', { ...queued(1), jobId: JOB.id });
  await putRecord(page, 'fillfree', 'queue', { ...queued(2), jobId: second.id });
  await putRecord(page, 'fillfree', 'queue', queued(3));
  await page.reload();
  await startApplying(page);
  await stopped(page);

  expect(await standing(page)).toEqual([
    'paused asks-no-ai',
    'paused asks-no-ai',
    'paused ready-to-submit',
  ]);
  expect(openRouter.seen.agentRequests).toHaveLength(1);

  await page.getByRole('button', { name: 'Write my own answers: Harbour Pilot 1' }).click();

  // Practice Studio's other application follows the choice, kept for the company.
  await expect
    .poll(() => standing(page), { timeout: 30_000, intervals: [500] })
    .toEqual(['paused own-answers', 'paused own-answers', 'paused ready-to-submit']);
  expect(await choicesKept(page)).toEqual({ 'practice studio': 'myself' });
  expect(openRouter.seen.agentRequests).toHaveLength(1);
});
