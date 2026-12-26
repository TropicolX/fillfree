import { expect } from './fixtures';
import { API, IN_OSLO, keepAnswer, setUp } from './agent-setup';
import { queued, rowsOf, startApplying, test } from './queue-steps';
import { answerBoards, siteSaw } from './sites';
import { putRecord } from './storage';

/*
 * SPEC 4.14: "For 'how did you hear about us?', fillfree answers from where it found the job." A
 * queued application whose job the feed found on the employer's own board says so, on a list that
 * shows its choices only once it's open, as the Greenhouse stand-in's does.
 */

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

test('a queued job fillfree found on the employer’s board says so where the form asks how they heard', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(120_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  await answerBoards(context, { [`${API}/4101`]: IN_OSLO });
  // The model's one turn: the submit, which "review before submit" leaves to the person.
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'queue', { ...queued(1), jobId: JOB.id });
  // Written past Dexie, which a page's live reads don't hear of: the page is read afresh.
  await page.reload();
  await startApplying(page);

  await expect
    .poll(async () => (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`), {
      timeout: 90_000,
      intervals: [500],
    })
    .toEqual(['paused ready-to-submit']);
  const tab = page
    .context()
    .pages()
    .find((each) => each.url().includes('/practice-studio/jobs/4101'));
  const saw = tab === undefined ? undefined : await siteSaw(tab);
  expect(saw?.state).toMatchObject({ question_4104: "Practice Studio's own site" });
  expect(saw?.submissions).toBe(0);
});
