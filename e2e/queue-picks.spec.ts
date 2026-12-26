import { expect } from './fixtures';
import { setUp } from './agent-setup';
import { lineUpOnly, queueTabs, rowsOf, settled, startApplying, test } from './queue-steps';
import { siteSaw } from './sites';

/*
 * A queued run's closed questions: the person's AI picks those their resume answers before the
 * run's own AI sees the page, and the run stops for one it leaves, in the form's words. The
 * Greenhouse stand-in's job 4800 asks two lists of the employer's own, each a list that shows its
 * choices only once opened: which harbour, which the test's AI picks, and a licence, which it
 * leaves.
 */

const HARBOUR = 'Which of our harbours would you work from?';
const LICENCE = 'Do you hold a boatmaster’s licence?';

test('a queued run picks the closed answers the resume gives before its AI’s turn, and stops for the one it doesn’t', async ({
  page,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  openRouter.picks = { 'Which of our harbours': ['Old Town'] };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await lineUpOnly(page, [700]);

  // Before the start: the open question its board shows, skipped, so the run has it.
  const before = page.getByRole('region', { name: /^Before fillfree starts/ });
  await expect(before.getByRole('heading', { level: 4 })).toHaveText(
    'What draws you to working on the water?',
    { timeout: 15_000 },
  );
  await before.getByRole('button', { name: 'Skip this question' }).click();
  await expect(before).toBeHidden();
  await startApplying(page);
  await settled(page);

  // It stopped for the licence before its own AI was asked anything of the page.
  const [row] = await rowsOf(page);
  expect(`${String(row?.state)} ${String(row?.why)}`).toBe('paused asked');
  // At the one stop, with what's only theirs to say: the right to work, and a visa.
  expect(row?.askedOf).toEqual([
    expect.stringContaining('legally authorised'),
    expect.stringContaining('sponsorship'),
    LICENCE,
  ]);
  // Not known answered till a run reads the page again.
  expect(row?.unreadOf).toEqual(row?.askedOf);
  await expect(page.getByRole('region', { name: /^Needs you/ })).toContainText(
    'It needs you for 3 questions on the page.',
  );
  expect(openRouter.seen.agentRequests).toHaveLength(0);

  // One request, with both lists and their choices, and nothing only the person tells.
  expect(openRouter.seen.pickRequests).toHaveLength(1);
  const sent = JSON.stringify(openRouter.seen.pickRequests[0]);
  for (const asked of [HARBOUR, '   - Old Town', LICENCE]) expect(sent).toContain(asked);
  for (const theirs of ['legally authorised', 'sponsorship', 'Gender', 'Veteran', 'Disability']) {
    expect(sent).not.toContain(theirs);
  }

  // On the page: the harbour chosen, the licence left for them, nothing sent.
  const [tab] = queueTabs(page);
  if (tab === undefined) throw new Error('no tab of the queue’s');
  const saw = await siteSaw(tab);
  expect(saw.state['question_4113']).toBe('Old Town');
  expect(saw.state['question_4114'] ?? '').toBe('');
  expect(saw.submissions).toBe(0);
});
