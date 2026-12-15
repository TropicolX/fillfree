import { expect } from './fixtures';
import { rowsOf, settled, test } from './queue-steps';
import { DRAFT, REUSED, startQueue, WHICH, WHY } from './reused-answers';
import { readStore } from './storage';

/*
 * SPEC 2.4: "Reviewing many at once: only what's new is highlighted, reused answers are marked
 * "same as you approved before", and every answer shows which entry it came from." A queue in
 * the mode fillfree starts in, "review before submit", runs three of the Greenhouse stand-in's
 * postings to their submit and holds each for the person: two whose answers are all ones they
 * approved, what they kept from Harbour Ferries among them, and one (job 4700) with the model's
 * new draft as well. Each row is read against its record. The real extension and its background
 * throughout.
 */

interface Kept {
  address: string;
  answers: { question: string; answer: string; came?: { from: string; company?: string } }[];
}

/** Where an answer came from, as its row names it. */
function entryOf({ from, company }: { from: string; company?: string }): string {
  if (from === 'kept') {
    return company === undefined
      ? 'From your answer on an earlier form'
      : `From your answer for ${company}`;
  }
  const words: Record<string, string> = {
    profile: 'From your profile',
    saved: 'From your saved answers',
    job: 'From where fillfree found the job',
  };
  return words[from] ?? `no entry for ${from}`;
}

const POSTED = [
  ['Harbour Pilot 1', '/jobs/4101'],
  ['Harbour Pilot 2', '/jobs/4102'],
  ['Harbour Pilot 600', '/jobs/4700'],
] as const;

test('a “Ready to submit” list highlights only what’s new, and shows each answer the same as approved before under its entry', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await startQueue({ page, context, extensionId, openRouter });
  await settled(page);
  expect((await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`)).toEqual([
    'paused ready-to-submit',
    'paused ready-to-submit',
    'paused ready-to-submit',
  ]);
  expect(openRouter.agentSteps).toEqual([]);

  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  const records = (await Promise.all(
    ids.map((id) => readStore(page, 'fillfree', 'records', id)),
  )) as Kept[];
  const ready = page.getByRole('region', { name: /^Ready to submit/ });
  await expect(ready.getByRole('listitem')).toHaveCount(3);
  for (const [title, path] of POSTED) {
    const row = ready.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) });
    const answers = records.find(({ address }) => address.endsWith(path))?.answers ?? [];
    // Every answer says where it came from: none is left out of both parts below. The form has
    // no locked field, the one kind kept without a source.
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.filter(({ came }) => came === undefined)).toEqual([]);
    const fresh = answers.filter(({ came }) => came?.from === 'new');
    const same = answers.filter(({ came }) => came !== undefined && came.from !== 'new');
    // Only the new answers are on the highlighter: the model's draft, on job 4700 alone.
    expect(fresh.map(({ answer }) => answer)).toEqual(path === '/jobs/4700' ? [DRAFT] : []);
    // The file the run attached is named first, by what it is: the resume, and no cover letter,
    // as none was kept for these jobs.
    await expect(row.locator('p').filter({ hasText: /^(Resume|Cover letter): / })).toHaveText([
      'Resume: alex-rivera.pdf',
    ]);
    await expect(row.locator('mark')).toHaveText(fresh.map(({ answer }) => answer));
    if (fresh.length > 0) {
      await expect(row.getByRole('group', { name: '1 new answer' })).toContainText(
        `${fresh[0]?.question ?? WHICH}${DRAFT}`,
      );
    } else {
      await expect(row.getByText(/new answers?$/)).toHaveCount(0);
    }
    // The rest are the same as approved before, each under the entry it came from: what they
    // kept from Harbour Ferries, reused at Practice Studio, and code's from their profile, their
    // "answer once" answers and where fillfree found the job.
    const entries = new Set(same.map(({ came }) => entryOf(came ?? { from: 'new' })));
    expect([...entries]).toEqual(
      expect.arrayContaining([
        'From your answer for Harbour Ferries',
        'From your profile',
        'From your saved answers',
        'From where fillfree found the job',
      ]),
    );
    const fold = row.getByRole('group', {
      name: `${String(same.length)} answers the same as you approved before`,
    });
    await fold.getByRole('button', { name: 'Show them' }).click();
    expect(await fold.getByRole('group').evaluateAll((all) => all.length)).toBe(entries.size);
    for (const { question, answer, came } of same) {
      await expect(
        fold.getByRole('group', { name: entryOf(came ?? { from: 'new' }) }),
      ).toContainText(`${question}${answer}`);
    }
    await expect(
      fold.getByRole('group', { name: 'From your answer for Harbour Ferries' }),
    ).toContainText(REUSED);
    expect(same.find(({ question }) => question.startsWith(WHY))?.answer).toBe(REUSED);
  }
});
