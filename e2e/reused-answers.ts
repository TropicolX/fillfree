import type { BrowserContext, Page } from '@playwright/test';
import { API, chooseMode, IN_OSLO, setUp } from './agent-setup';
import type { MockOpenRouter } from './mock-openrouter';
import { queued } from './queue-steps';
import { answerBoards } from './sites';
import { putRecord } from './storage';

/*
 * What the person kept and what the model drafts, for a queue of three of the Greenhouse stand-in's
 * postings (SPEC 2.4): what they answered at Harbour Ferries to the question about the water,
 * which all three ask, and a draft for the open question only job 4700 asks, which nothing kept
 * answers.
 */

export const WHY = 'What draws you to working on the water?';
export const WHICH = 'Which of our crossings would you most like to work on, and why?';

/** What they answered at Harbour Ferries, kept with its company marked, as the panel keeps it. */
export const KEPT = {
  id: 'answer-water',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'answers',
  question: WHY,
  category: 'general',
  words: 'Harbour Ferries runs the routes I grew up on, and I want to keep them running.',
  standing: null,
  company: 'Harbour Ferries',
  label: '',
  facts: [],
  taps: [],
  when: null,
  where: null,
  questionKinds: [],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
};
/** The same words, at Practice Studio. */
export const REUSED =
  'Practice Studio runs the routes I grew up on, and I want to keep them running.';
/** The model's new draft, for the question only job 4700 asks. */
export const DRAFT =
  'The night crossing to the islands, for the quiet and the care it asks of a crew.';

export const POSTINGS = [4101, 4102, 4700];

/** A posting's row, for its job as the feed keeps one, so the company's name is known. */
export const rowOf = (posting: number) => {
  const row = queued(posting - 4100);
  const job = {
    id: `job-${String(posting)}`,
    createdAt: 1_000,
    updatedAt: 1_000,
    source: 'greenhouse',
    sourceId: `practice-studio/${String(posting)}`,
    title: row.title,
    company: 'Practice Studio',
    place: 'Oslo, Norway',
    listing: row.address,
    application: { state: 'unknown' },
    alsoOn: [],
  };
  return { job, row: { ...row, jobId: job.id } };
};

/**
 * Onboarding, the mode chosen where one is given, the board placing the postings in Oslo so the
 * answers saved cover the rest, the model's turns, what they kept and the three postings queued
 * with their jobs, then "Start applying" on the Applications page.
 */
export async function startQueue(
  {
    page,
    context,
    extensionId,
    openRouter,
  }: { page: Page; context: BrowserContext; extensionId: string; openRouter: MockOpenRouter },
  mode?: [string, string?],
) {
  await setUp(page, extensionId);
  if (mode !== undefined) await chooseMode(page, extensionId, ...mode);
  await answerBoards(
    context,
    Object.fromEntries(POSTINGS.map((posting) => [`${API}/${String(posting)}`, IN_OSLO])),
  );
  // The model's turns: on job 4700, a draft for the question nothing kept answers; on each, the
  // submit, found by its words in that page's view.
  openRouter.agentSteps.push(
    { onPage: WHICH, action: 'fill', on: WHICH, value: DRAFT },
    ...POSTINGS.map(() => ({ action: 'click', on: 'Submit application' })),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'bank', KEPT);
  for (const { job, row } of POSTINGS.map(rowOf)) {
    await putRecord(page, 'fillfree', 'jobs', job);
    await putRecord(page, 'fillfree', 'queue', row);
  }
  // Written past Dexie, which a page's live reads don't hear of: the page is read afresh.
  await page.reload();
  await page.getByRole('button', { name: 'Start applying' }).click();
}
