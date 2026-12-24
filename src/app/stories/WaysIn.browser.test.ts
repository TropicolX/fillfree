import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { BankEntry, type StoryFields } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { examplesFor, PRACTICE_QUESTIONS, questionOn } from '../../questions/practice';
import type { Live } from '../live';
import type { Stocking } from './WayIn';
import { StoriesPage } from './StoriesPage';
import type { StoryChanges } from './changes';
import type { Applications } from './used-in';

/* The ways to add stories from the Stories head, over a made-up deck officer's resume and bank. */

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

/** The head's main action, the white pill, whatever it says now. */
const pill = () => page.getByRole('banner').getByRole('button').first();
const way = (name: string) => page.getByRole('banner').getByRole('button', { name, exact: true });
/** "Bring one in", the link the other ways fold under once there are stories. */
const bring = () => page.getByRole('banner').getByRole('button', { name: 'Bring one in' });
const bringMenu = () => page.getByRole('menu', { name: 'Bring one in' });

/** Starts a way from "Bring one in"'s menu. */
async function bringIn(name: string) {
  await bring().click();
  await bringMenu().getByRole('menuitem', { name, exact: true }).click();
}

/** Tells the line asked `TOLD`, and keeps what was heard. */
async function tellAndKeep() {
  await page.getByRole('textbox', { name: 'What’s the story behind this?' }).fill(TOLD);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'These are right' }).click();
}

describe('"From your resume"', () => {
  it('starts from the pill on a first visit, alone in the page’s place, and says what it kept once back', async () => {
    show(resume);
    await expect.element(pill()).toHaveTextContent('Start from your resume');
    await expect.element(way('From your resume')).not.toBeInTheDocument();
    await pill().click();
    await expect.element(page.getByRole('banner')).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { name: 'Stories', level: 1 })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: `“${RADAR}”` })).toHaveFocus();
    await tellAndKeep();
    await page.getByRole('button', { name: 'Done for now' }).click();

    // The pill that started it is still where it was, now telling the next question's story.
    await expect.element(pill()).toHaveFocus();
    await expect.element(pill()).toHaveTextContent('Tell one about a disagreement');
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept a story from your resume.' }))
      .toBeVisible();
    // What was kept is in the list, and its line isn't asked again.
    await expect
      .element(page.getByRole('region', { name: 'Your stories 1' }).getByText(RADAR))
      .toBeVisible();
    await bringIn('From your resume');
    await expect.element(page.getByRole('heading', { name: `“${WAIT}”` })).toHaveFocus();

    // Left with nothing more kept, nothing is said. One line is left, so there's nothing to skip
    // to: only "Cancel".
    await expect
      .element(page.getByRole('button', { name: 'Skip this one' }))
      .not.toBeInTheDocument();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(bring()).toHaveFocus();
    await expect.element(page.getByText('Kept a story from your resume.')).not.toBeInTheDocument();
  });

  it('is offered no more once every line has its story, and the keyboard goes to the pill', async () => {
    show(resume);
    await pill().click();
    await tellAndKeep();
    await tellAndKeep();

    await expect.element(pill()).toHaveFocus();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept 2 stories from your resume.' }))
      .toBeVisible();
    await bring().click();
    await expect.element(bringMenu().getByRole('menuitem').first()).toBeVisible();
    expect(bringMenu().getByRole('menuitem', { name: 'From your resume' }).query()).toBeNull();
  });

  it('isn’t offered before a resume is read', async () => {
    show(undefined);
    await expect.element(pill()).toHaveTextContent('Start interview practice');
    await expect
      .element(page.getByRole('banner').getByText('From your resume'))
      .not.toBeInTheDocument();
  });
});

describe('"Interview practice"', () => {
  const asked = (question: string) => page.getByRole('heading', { name: question });
  const TIP = 'Interviewers listen for your part. Next time, say what you did, with “I”.';
  const WE = 'We moved the launch, and it shipped on time.';

  it('asks five questions with examples, a tip over each story’s chips, and keeps only what’s kept, named by its first fact', async () => {
    // No resume needed.
    const { given } = show(undefined);
    await pill().click();

    const [first = '', second = ''] = PRACTICE_QUESTIONS;
    await expect.element(asked(first)).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'Interview practice Question 1 of 5' }))
      .toBeVisible();
    await expect.element(page.getByText(examplesFor(first))).toBeVisible();
    // The grey story in the box says it's one, so it isn't read as told already.
    await expect
      .element(page.getByRole('textbox', { name: 'What happened?' }))
      .toHaveAttribute('placeholder', expect.stringMatching(/^For example, \S/u));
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
    await pill().click();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(WE);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();
    await page.getByRole('button', { name: 'Done for now' }).click();

    // The story kept covers a disagreement, so the pill now asks for the next.
    await expect.element(pill()).toHaveFocus();
    await expect.element(pill()).toHaveTextContent('Tell one about a mistake');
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

    await bringIn('Interview practice');
    await expect.element(asked(PRACTICE_QUESTIONS[5] ?? '')).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'Interview practice Question 1 of 5' }))
      .toBeVisible();
  });
});

describe('the page round a way in', () => {
  it('gives way to it from the right, and comes back from the left, but only from a way in', async () => {
    await withMotion();
    const shiftOf = (part: Element | null | undefined) =>
      (part?.getAnimations()[0]?.effect as KeyframeEffect | undefined)?.getKeyframes()[0]?.[
        'transform'
      ];
    const list = () =>
      page.getByRole('heading', { name: 'Your stories' }).element().closest('section')
        ?.parentElement;
    show(undefined);
    // As it opens, it's just there.
    expect(shiftOf(list())).toBeUndefined();

    await pill().click();
    const practice = page.getByRole('region', { name: 'Interview practice Question 1 of 5' });
    expect(shiftOf(practice.element().parentElement)).toMatch(/^translateX\((?!-)/u);
    for (const each of document.getAnimations()) each.finish();

    await page.getByRole('button', { name: 'Done for now' }).click();
    expect(shiftOf(list())).toMatch(/^translateX\(.*-/u);
  });
});

describe('"Tell one about …"', () => {
  it('asks the next question’s, and a story kept there moves the count and the pill on', async () => {
    const { given } = show(undefined);
    await pill().click();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();
    await page.getByRole('button', { name: 'Done for now' }).click();
    await expect.element(pill()).toHaveTextContent('Tell one about a mistake');
    await expect.element(page.getByRole('banner').getByText('1 of 7')).toBeVisible();

    await pill().click();
    const question = questionOn('mistake') ?? '';
    await expect.element(page.getByRole('heading', { name: question })).toHaveFocus();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    expect(given.at(-1)?.questionKinds).toEqual(['a-time-when', 'mistake']);
    await expect.element(pill()).toHaveFocus();
    await expect.element(pill()).toHaveTextContent('Tell one about taking the lead');
    await expect.element(page.getByRole('banner').getByText('2 of 7')).toBeVisible();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept a story about a mistake.' }))
      .toBeVisible();
  });
});

describe('"From a letter or review"', () => {
  it('finds the stories in what’s pasted, and says what it kept once back', async () => {
    // No resume needed.
    const { given } = show(undefined);
    await way('From a letter or review').click();
    await page
      .getByRole('textbox', { name: 'Paste it here' })
      .fill(`Dear crewing team,\n\n${TOLD}`);
    await page.getByRole('button', { name: 'Find the stories' }).click();
    await expect.element(page.getByRole('textbox', { name: 'The story' })).toHaveValue(TOLD);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    // Its link has folded under "Bring one in" now there's a story, so the keyboard goes there.
    await expect.element(bring()).toHaveFocus();
    await expect.element(way('From a letter or review')).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept a story from what you pasted.' }))
      .toBeVisible();
    expect(given.map((story) => story.source)).toEqual(['imported']);
  });
});
