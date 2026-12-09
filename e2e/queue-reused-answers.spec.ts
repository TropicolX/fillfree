import { expect } from './fixtures';
import { queueTabs, rowsOf, settled, test } from './queue-steps';
import { DRAFT, REUSED, startQueue, WHICH, WHY } from './reused-answers';
import { siteSaw } from './sites';
import { readStore } from './storage';

/*
 * SPEC 2.4: "Auto-submit (4.9) only sends free-text answers the person has already approved,
 * reused as they were except for the company name. Any new draft waits in "ready to submit"." An
 * auto-submit queue of three of the Greenhouse stand-in's postings, placed in Oslo by their board
 * so the answers saved cover the rest, with what the person answered at Harbour Ferries to the
 * question about the water kept. Two postings ask only that; the third (job 4700) also asks an
 * open question nothing kept answers, which the model drafts.
 */

test('an auto-submit queue sends what they approved, reused but for the company’s name, and holds a new draft ready to submit', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await startQueue({ page, context, extensionId, openRouter }, ['Submit for me', '10']);
  await settled(page);

  // The two whose answers they approved are sent; the one with a new draft waits for them.
  const rows = await rowsOf(page);
  expect(
    Object.fromEntries(rows.map(({ title, state, why }) => [title, `${state} ${String(why)}`])),
  ).toEqual({
    'Harbour Pilot 1': 'ended sent',
    'Harbour Pilot 2': 'ended sent',
    'Harbour Pilot 600': 'paused ready-to-submit',
  });
  expect(openRouter.agentSteps).toEqual([]);
  // What each sent held, as its record keeps it: what they approved, word for word but for the
  // company's name.
  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  const records = (await Promise.all(
    ids.map((id) => readStore(page, 'fillfree', 'records', id)),
  )) as {
    address: string;
    sentAt?: number;
    answers: { question: string; answer: string; came?: object }[];
  }[];
  for (const posting of [4101, 4102]) {
    const sent = records.find(({ address }) => address.endsWith(`/jobs/${String(posting)}`));
    expect(sent?.sentAt).toEqual(expect.any(Number));
    expect(sent?.answers.find(({ question }) => question.startsWith(WHY))?.answer).toBe(REUSED);
  }
  // Each answer the one held has says where it came from: the kept one with the company it was
  // for, code's from the profile, "answer once" or where fillfree found the job, and the draft new.
  const held4700 = records.find(({ address }) => address.endsWith('/jobs/4700'));
  const came = (words: string) =>
    held4700?.answers.find(({ question }) => question.startsWith(words))?.came;
  expect(came(WHY)).toEqual({ from: 'kept', company: 'Harbour Ferries' });
  expect(came(WHICH)).toEqual({ from: 'new' });
  expect(came('First Name')).toEqual({ from: 'profile' });
  expect(came('Are you legally authorised')).toEqual({ from: 'saved' });
  expect(came('How did you hear')).toEqual({ from: 'job' });
  // The one held is in its tab, not submitted, with the same reuse and the model's draft.
  await expect.poll(() => queueTabs(page).length).toBe(1);
  const [held] = queueTabs(page);
  expect(held?.url()).toContain('/jobs/4700');
  const saw = held === undefined ? undefined : await siteSaw(held);
  expect(saw?.submissions).toBe(0);
  expect(saw?.state).toMatchObject({ question_4105: REUSED, question_4112: DRAFT });
  const ready = page.getByRole('region', { name: /^Ready to submit/ });
  await expect(ready.getByRole('listitem')).toHaveCount(1);
});
