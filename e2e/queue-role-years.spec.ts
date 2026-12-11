import { expect } from './fixtures';
import { setUp } from './agent-setup';
import { lineUpOnly, queueTabs, settled, startApplying, test } from './queue-steps';
import { siteSaw } from './sites';

/*
 * A queued run's years in this type of role: not asked before the queue starts, as the run
 * answers them. The person's AI names the resume's jobs that were that kind of work, and code
 * adds up their dates. The Greenhouse stand-in's job 4900 asks it as a list. The made-up resume's
 * second job, a product designer's from 2017 to 2021, is the one named: three years, never the
 * eight the whole resume spans.
 */

const ROLE = 'How many years of experience do you have in this type of role?';

test('a queued run answers years in this type of role from the jobs its AI names, counting their dates in code', async ({
  page,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  openRouter.jobsLike = [2];
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await lineUpOnly(page, [800]);

  // Before the start: the open question its board shows, skipped; never the years.
  const before = page.getByRole('region', { name: /^Before fillfree starts/ });
  await expect(before.getByRole('heading', { level: 4 })).toHaveText(
    'What draws you to working on the water?',
    { timeout: 15_000 },
  );
  await expect(before).not.toContainText(ROLE);
  await before.getByRole('button', { name: 'Skip this question' }).click();
  await expect(before).toBeHidden();
  await startApplying(page);
  await settled(page);

  // One request, with the resume's jobs, numbered, and the job.
  expect(openRouter.seen.jobsLikeRequests).toHaveLength(1);
  const sent = JSON.stringify(openRouter.seen.jobsLikeRequests[0]);
  expect(sent).toContain('2. Product Designer at Tessel');
  expect(sent).toContain('The job: Harbour Pilot 800');

  // On the page: three years, as the named job alone spans; nothing sent.
  const [tab] = queueTabs(page);
  if (tab === undefined) throw new Error('no tab of the queue’s');
  const saw = await siteSaw(tab);
  expect(saw.state['question_4115']).toBe('3-5 years');
  expect(saw.submissions).toBe(0);
});
