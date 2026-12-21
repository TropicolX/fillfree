import { expect } from './fixtures';
import { setUp, test } from './agent-setup';
import { GREENHOUSE, panelBeside, runStatus, siteSaw, type StandIn } from './sites';

/*
 * "Fill and answer with my AI" on the side panel, on a page asking years in this type of role: the
 * person's AI names the resume's jobs that were that kind of work before the model's turn, and
 * code adds up their dates, as a queued run does. The made-up resume's second job, a product
 * designer's from 2017 to 2021, is the one named: three years, never the eight the whole resume
 * spans. The model's turns are played by the stand-in for OpenRouter, which has none to play.
 */

const ROLE_YEARS: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4900',
};

test('lets fillfree apply on a page asking years in this type of role, answering it from the jobs its AI names', async ({
  context,
  page,
  extensionId,
  openRouter,
}) => {
  await setUp(page, extensionId);
  openRouter.jobsLike = [2];
  const { panel, job } = await panelBeside(context, extensionId, ROLE_YEARS);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/);

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  // Three years, as the named job alone spans.
  await expect
    .poll(async () => (await siteSaw(job)).state['question_4115'], { timeout: 15_000 })
    .toBe('3-5 years');
  expect(openRouter.seen.jobsLikeRequests).toHaveLength(1);
  const sent = JSON.stringify(openRouter.seen.jobsLikeRequests[0]);
  expect(sent).toContain('2. Product Designer at Tessel');
  expect((await siteSaw(job)).submissions).toBe(0);
});
