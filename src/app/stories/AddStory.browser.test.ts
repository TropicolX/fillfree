import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { BankEntry, type StoryFields } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { examplesFor, PRACTICE_QUESTIONS } from '../../questions/practice';
import type { Live } from '../live';
import type { Stocking } from './AddStory';
import { StoriesPage } from './StoriesPage';
import type { StoryChanges } from './changes';
import type { Applications } from './used-in';

/* "Add a story" on the Stories page, over a made-up deck officer's resume and bank. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const RADAR = 'Trained three new deckhands on the radar';
const WAIT = 'Cut the boarding wait by half';

const resume = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  experience: [
    {
      id: 'j1',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2021',
      end: null,
      current: true,
      highlights: [RADAR, WAIT],
    },
  ],
});

const TOLD = 'Two of them had never used radar, so I ran it with them every night for a month.';

/** Changes that save: what these tests look at is stocking up. */
const SAVED: StoryChanges = {
  themes: () => Promise.resolve(),
  private: () => Promise.resolve(),
  people: () => Promise.resolve(),
  exactFigures: () => Promise.resolve(),
  edit: () => Promise.resolve(),
  delete: () => Promise.resolve(),
  merge: () => Promise.resolve([]),
  restore: () => Promise.resolve(),
};

/** No applications known: what these tests look at is stocking up. */
const NONE_KNOWN: Applications = {
  record: () => Promise.resolve(undefined),
  job: () => Promise.resolve(undefined),
};

/**
 * The page over a bank that keeps what it's given and is read again, as the dashboard's is, with
 * `profile` as the resume read. What it's given is in `given`.
 */
function show(profile: Profile | undefined) {
  let kept: readonly BankEntry[] = [];
  const given: StoryFields[] = [];
  const listeners = new Set<() => void>();
  const stories: Live<readonly BankEntry[] | undefined> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => kept,
  };
  const stocking: Stocking = {
    profile: () => Promise.resolve(profile),
    find: () => Promise.resolve([TOLD]),
    hear: () => Promise.resolve(['two had never used radar', 'every night']),
    keep: (fields: StoryFields) => {
      given.push(fields);
      const entry = BankEntry.parse({
        id: `s${String(kept.length)}`,
        createdAt: 1,
        updatedAt: 1,
        profileId: null,
        shelf: 'stories',
        ...fields,
      });
      kept = [entry, ...kept];
      for (const each of listeners) each();
      return Promise.resolve();
    },
  };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(StoriesPage, { stories, stocking, applications: NONE_KNOWN, changes: SAVED }),
    );
  });
  return { given };
}

const card = () => page.getByRole('group', { name: 'From your resume' });
const start = () => card().getByRole('button', { name: 'Start' });

/** Tells the line asked `TOLD`, and keeps what was heard. */
async function tellAndKeep() {
  await page.getByRole('textbox', { name: 'What’s the story behind this?' }).fill(TOLD);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'These are right' }).click();
}

describe('"Add a story"', () => {
  it('opens "From your resume" where the cards were, and says what it kept once back', async () => {
    show(resume);
    await expect
      .element(card())
      .toHaveTextContent(
        'From your resumeA line of your resume at a time: what’s the story behind it?Start',
      );
    await start().click();
    await expect.element(card()).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { name: `“${RADAR}”` })).toHaveFocus();
    await tellAndKeep();
    await page.getByRole('button', { name: 'Done for now' }).click();

    await expect.element(start()).toHaveFocus();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept a story from your resume.' }))
      .toBeVisible();
    // What was kept is in the list, and its line isn't asked again.
    await expect
      .element(page.getByRole('region', { name: 'Your stories 1' }).getByText(RADAR))
      .toBeVisible();
    await start().click();
    await expect.element(page.getByRole('heading', { name: `“${WAIT}”` })).toHaveFocus();

    // Left with nothing more kept, nothing is said. One line is left, so there's nothing to skip
    // to: only "Cancel".
    await expect
      .element(page.getByRole('button', { name: 'Skip this one' }))
      .not.toBeInTheDocument();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(start()).toHaveFocus();
    await expect.element(page.getByText('Kept a story from your resume.')).not.toBeInTheDocument();
  });

  it('says so, and gives the keyboard to its title, once every line has its story', async () => {
    show(resume);
    await start().click();
    await tellAndKeep();
    await tellAndKeep();

    await expect.element(page.getByRole('heading', { name: 'Add a story' })).toHaveFocus();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept 2 stories from your resume.' }))
      .toBeVisible();
    await expect
      .element(card())
      .toHaveTextContent('From your resumeEvery line of your resume has its story.');
    await expect.element(start()).not.toBeInTheDocument();
  });

  it('offers no way in before a resume is read', async () => {
    show(undefined);
    await expect
      .element(card())
      .toHaveTextContent('From your resumeIts lines come here once fillfree has read your resume.');
    await expect.element(start()).not.toBeInTheDocument();
  });
});

describe('"Interview practice"', () => {
  const practice = () => page.getByRole('group', { name: 'Interview practice' });
  const asked = (question: string) => page.getByRole('heading', { name: question });
  const TIP = 'Interviewers listen for your part. Next time, say what you did, with “I”.';
  const WE = 'We moved the launch, and it shipped on time.';

  it('asks five questions with examples, a tip over each story’s chips, and keeps only what’s kept, named by its first fact', async () => {
    // No resume needed.
    const { given } = show(undefined);
    await expect
      .element(practice())
      .toHaveTextContent(
        'Interview practiceFive minutes of questions interviewers ask. Say or type what happened.Start',
      );
    await practice().getByRole('button', { name: 'Start' }).click();

    const [first = '', second = ''] = PRACTICE_QUESTIONS;
    await expect.element(asked(first)).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'Interview practice Question 1 of 5' }))
      .toBeVisible();
    await expect.element(page.getByText(examplesFor(first))).toBeVisible();
    await expect.element(page.getByText(TIP)).not.toBeInTheDocument();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(WE);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect.element(page.getByRole('status').filter({ hasText: TIP })).toBeVisible();
    await page.getByRole('button', { name: 'Remove every night' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    await expect.element(asked(second)).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'Interview practice Question 2 of 5' }))
      .toBeVisible();
    await expect.element(page.getByText(TIP)).not.toBeInTheDocument();
    expect(given).toEqual([
      {
        label: 'two had never used radar',
        words: WE,
        where: null,
        taps: [],
        facts: [{ id: 'heard-1', text: 'two had never used radar', confirmed: true }],
        // On the question's theme, a disagreement.
        questionKinds: ['a-time-when', 'disagreement'],
      },
    ]);
  });

  it('asks the next five the next time, and says what it kept once back', async () => {
    show(undefined);
    await practice().getByRole('button', { name: 'Start' }).click();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(WE);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();
    await page.getByRole('button', { name: 'Done for now' }).click();

    const again = practice().getByRole('button', { name: 'Start' });
    await expect.element(again).toHaveFocus();
    await expect
      .element(
        page.getByRole('status').filter({ hasText: 'Kept a story from interview practice.' }),
      )
      .toBeVisible();
    // Named by its first fact, starting with a capital.
    await expect
      .element(
        page.getByRole('region', { name: 'Your stories 1' }).getByText('Two had never used radar'),
      )
      .toBeVisible();

    await again.click();
    await expect.element(asked(PRACTICE_QUESTIONS[5] ?? '')).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'Interview practice Question 1 of 5' }))
      .toBeVisible();
  });
});

describe('"From a letter or review"', () => {
  const writing = () => page.getByRole('group', { name: 'From a letter or review' });

  it('finds the stories in what’s pasted, and says what it kept once back', async () => {
    // No resume needed.
    const { given } = show(undefined);
    await expect
      .element(writing())
      .toHaveTextContent(
        'From a letter or reviewPaste a cover letter, a past answer, a reference or a review, and fillfree finds the stories.Start',
      );
    await writing().getByRole('button', { name: 'Start' }).click();
    await page
      .getByRole('textbox', { name: 'Paste it here' })
      .fill(`Dear crewing team,\n\n${TOLD}`);
    await page.getByRole('button', { name: 'Find the stories' }).click();
    await expect.element(page.getByRole('textbox', { name: 'The story' })).toHaveValue(TOLD);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    await expect.element(writing().getByRole('button', { name: 'Start' })).toHaveFocus();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept a story from what you pasted.' }))
      .toBeVisible();
    expect(given.map((story) => story.source)).toEqual(['imported']);
  });
});
